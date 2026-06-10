"use strict";
const db = require("../models");
const { Sequelize } = require("sequelize");
const redisService = require("../utils/redisService");

const getCacheKey = (prefix, params = {}) => {
  if (!params || Object.keys(params).length === 0) {
    return `pms:dashboard:${prefix}:all`;
  }
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${key}:${params[key] ?? ""}`)
    .join(":");
  return `pms:dashboard:${prefix}:${sortedParams}`;
};


/**
 * Single dashboard query — runs 3 parallel DB calls:
 *  1. Total project count + status breakdown
 *  2. Top 10 states by number of completed projects
 *  3. Sector-wise project distribution
 */
const getDashboard = async () => {
  const [statusData, stateWise, sectorData] = await Promise.all([
    getStatusCounts(),
    getTopStatesByCompleted(),
    getSectorDistribution(),
  ]);

  return { ...statusData, stateWise, sectorDistribution: sectorData };
};

/* ─────────────────────────────────────────────
   Financial summary (project + financial totals)
───────────────────────────────────────────── */
const getFinancialSummary = async () => {
  const [totalProjects, totalProjectCost, totalCentralShare, totalStateShare] =
    await Promise.all([
      db.projects.count(),
      db.projectFinancialDetails.sum("totalProjectCost"),
      db.projectFinancialDetails.sum("centralSupport"),
      db.projectFinancialDetails.sum("stateSupport"),
    ]);

  return {
    totalProjects: totalProjects || 0,
    totalProjectCost: totalProjectCost ?? 0,
    totalCentralShare: totalCentralShare ?? 0,
    totalStateShare: totalStateShare ?? 0,
  };
};

/* ─────────────────────────────────────────────
   Project type -> state wise summary
───────────────────────────────────────────── */
const getProjectTypeStateSummary = async () => {
  const query = `SELECT
       pt.name AS "projectType",
       s.name  AS "state",
       COUNT(p."Id") AS "totalProjects",
       SUM(CASE WHEN p.status IN ('Complete', 'Completed') THEN 1 ELSE 0 END) AS "completed",
       SUM(CASE WHEN p.status IN ('Complete', 'Completed') THEN 0 ELSE 1 END) AS "ongoing",
       COALESCE(SUM(pfd."totalProjectCost"), 0) AS "amount"
     FROM projects p
     JOIN "projectTypes" pt ON pt."Id" = p."projectTypeId"
     JOIN districts d ON d."Id" = p."districtId"
     JOIN states s ON s."Id" = d."stateId"
     JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
     GROUP BY pt.name, s.name
     ORDER BY pt.name ASC, s.name ASC`;

  const rows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const grouped = {};

  for (const row of rows) {
    const projectType = row.projectType;
    if (!grouped[projectType]) {
      grouped[projectType] = {
        total_projects: 0,
        state_wise_data: [],
      };
    }

    const total = parseInt(row.totalProjects, 10) || 0;
    const completed = parseInt(row.completed, 10) || 0;
    const ongoing = parseInt(row.ongoing, 10) || 0;

    grouped[projectType].total_projects += total;
    grouped[projectType].state_wise_data.push({
      state: row.state,
      total,
      completed,
      ongoing,
      amount: row.amount ?? 0,
    });
  }

  return Object.entries(grouped).map(([projectType, data]) => ({
    [projectType]: data,
  }));
};

/* ─────────────────────────────────────────────
   Homepage data summary
───────────────────────────────────────────── */
const getHomepageData = async () => {
  const [
    totalProjectsSanctioned,
    totalDistrictsCovered,
    statesCoveredRow,
    totalCentralRelease,
    totalStateRelease,
  ] = await Promise.all([
    db.projects.count({
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: true,
          where: {
            totalProjectCost: {
              [Sequelize.Op.ne]: null,
            },
          },
        },
      ],
      distinct: true,
      col: "Id",
    }),
    db.projects.count({
      distinct: true,
      col: "districtId",
    }),
    db.projects.findOne({
      attributes: [
        [
          Sequelize.fn(
            "COUNT",
            Sequelize.fn("DISTINCT", Sequelize.col("district.stateId"))
          ),
          "totalStatesCovered",
        ],
      ],
      include: [
        {
          model: db.districts,
          as: "district",
          attributes: [],
          required: true,
        },
      ],
      raw: true,
    }),
    db.projectFinancialDetails.sum("total_central_release"),
    db.projectFinancialDetails.sum("total_state_release"),
  ]);

  return {
    totalProjectsSanctioned: totalProjectsSanctioned || 0,
    totalBeneficiaries: null,
    totalDistrictsCovered: totalDistrictsCovered || 0,
    totalStatesCovered:
      parseInt(statesCoveredRow?.totalStatesCovered, 10) || 0,
    totalFundsReleased:
      (totalCentralRelease ?? 0) + (totalStateRelease ?? 0),
  };
};

/* ─────────────────────────────────────────────
   1. Total projects + count per status
───────────────────────────────────────────── */
const getStatusCounts = async () => {
  const totalProjects = await db.projects.count();
  const statusRows = await db.projects.findAll({
    attributes: [
      "status",
      [Sequelize.fn("COUNT", Sequelize.col("Id")), "count"],
    ],
    group: ["status"],
    raw: true,
  });

  const statusCounts = statusRows.reduce((acc, row) => {
    acc[row.status || "Unspecified"] = parseInt(row.count, 10) || 0;
    return acc;
  }, {});

  const delayedProjects = await db.projects.count({
    where: {
      status: "Not Incomplete",
      expectedCompletionDate: {
        [db.Sequelize.Op.lt]: db.Sequelize.literal("CURRENT_DATE"),
      },
    },
  });

  statusCounts.delayed = delayedProjects;

  return { totalProjects, statusCounts };
};

/* ─────────────────────────────────────────────
   2. Top 10 states by completed project count
   projects → districts → states
───────────────────────────────────────────── */
const getTopStatesByCompleted = async () => {
  const query = `SELECT
       s."Id"        AS "stateId",
       s.name        AS "stateName",
       COUNT(p."Id") AS "totalProjects",
       SUM(CASE WHEN p.status = 'Completed' THEN 1 ELSE 0 END) AS "completedProjects"
     FROM projects p
     INNER JOIN districts d ON p."districtId" = d."Id"
     INNER JOIN states s    ON d."stateId"    = s."Id"
     GROUP BY s."Id", s.name
     HAVING COUNT(p."Id") > 0
     ORDER BY "completedProjects" DESC`;

  const rows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  return rows.map((row, i) => ({
    rank: i + 1,
    stateId: row.stateId,
    stateName: row.stateName || "Unknown",
    totalProjects: parseInt(row.totalProjects, 10) || 0,
    completedProjects: parseInt(row.completedProjects, 10) || 0,
  }));
};

/* ─────────────────────────────────────────────
   3. Sector-wise project distribution
───────────────────────────────────────────── */
const getSectorDistribution = async () => {
  const totalProjects = await db.projects.count();

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    order: [["name", "ASC"]],
    raw: true,
  });

  const sectorRows = await db.projects.findAll({
    attributes: [
      "sectorId",
      [Sequelize.fn("COUNT", Sequelize.col("projects.Id")), "count"],
    ],
    include: [
      { model: db.sectors, as: "sector", attributes: [], required: false },
    ],
    group: ["projects.sectorId", "sector.Id"],
    raw: true,
  });

  const countBySectorId = sectorRows.reduce((acc, row) => {
    acc[row.sectorId] = parseInt(row.count, 10) || 0;
    return acc;
  }, {});

  return allSectors.map((s) => {
    const count = countBySectorId[s.Id] ?? 0;
    const percentage =
      totalProjects > 0
        ? Math.round((count / totalProjects) * 10000) / 100
        : 0;
    return { sectorId: s.Id, name: s.name, count, percentage };
  });
};

const VALID_PMJVK_STATUSES = [
  "Completed",
  "WIP",
  "All",
  "Not Started",
  "Overdue",
];

// TODO: replace with calculated overdue logic when provided
const getPmjvkOverdueCondition = (alias = "p") =>
  `${alias}."status" = 'Overdue'`;

const getPmjvkNUnitsExpr = (alias = "p") =>
  `COALESCE(${alias}."nUnits", 0)::numeric`;

const getPmjvkDroppedUnitsExpr = (alias = "p") =>
  `COALESCE(${alias}."droppedUnitsNumber", 0)::numeric`;

const getPmjvkTotalCostExpr = (alias = "pfd") =>
  `COALESCE(${alias}."totalProjectCost", 0)::numeric`;

const getPmjvkUnitDroppedExpr = (alias = "p") =>
  `COALESCE(${alias}."unitDropped", 0)::numeric`;

const getPmjvkUnitsCompletedExpr = (alias = "p") =>
  `COALESCE(${alias}."unitsCompleted", 0)::numeric`;

const getPmjvkWorkInProgressUnitsExpr = (alias = "p") =>
  `COALESCE(${alias}."workInProgressUnits", 0)::numeric`;

const getPmjvkEffectiveUnitsExpr = (alias = "p") =>
  `(${getPmjvkNUnitsExpr(alias)} - ${getPmjvkUnitDroppedExpr(alias)})`;

const getPmjvkCompletedCondition = (alias = "p") =>
  `${getPmjvkEffectiveUnitsExpr(alias)} = ${getPmjvkUnitsCompletedExpr(alias)}`;

const getPmjvkWipCondition = (alias = "p") => {
  const completed = getPmjvkCompletedCondition(alias);
  return `NOT (${completed}) AND ${getPmjvkWorkInProgressUnitsExpr(alias)} > 0`;
};

const getPmjvkDerivedNotStartedFilterCondition = (alias = "p") => {
  const completed = getPmjvkCompletedCondition(alias);
  const wip = getPmjvkWipCondition(alias);
  return `NOT (${completed}) AND NOT (${wip})`;
};

const getPmjvkStatusFilterCondition = (status, alias = "p") => {
  if (status === "Completed") return getPmjvkCompletedCondition(alias);
  if (status === "WIP") return getPmjvkWipCondition(alias);
  if (status === "Not Started") return getPmjvkDerivedNotStartedFilterCondition(alias);
  if (status === "Overdue") return getPmjvkOverdueCondition(alias);
  return null;
};

const derivePmjvkNotStartedCount = (total, completed, wip) =>
  Math.max(0, Number(total) - Number(completed) - Number(wip));

const getPmjvkStatusCountSelectSql = (alias = "p", { countUnits = false } = {}) => {
  const completed = getPmjvkCompletedCondition(alias);
  const workInProgressUnits = getPmjvkWorkInProgressUnitsExpr(alias);
  const overdue = getPmjvkOverdueCondition(alias);
  const countExpr = countUnits ? getPmjvkEffectiveUnitsExpr(alias) : "1";
  return {
    completed: `SUM(CASE WHEN ${completed} THEN ${countExpr} ELSE 0 END)`,
    wip: `SUM(CASE WHEN NOT (${completed}) AND ${workInProgressUnits} > 0 THEN ${countExpr} ELSE 0 END)`,
    overdue: `SUM(CASE WHEN ${overdue} THEN ${countExpr} ELSE 0 END)`,
  };
};

const mapPmjvkAggregatedStatusCounts = ({
  total = 0,
  completed = 0,
  wip = 0,
  overdue = 0,
}) => {
  const totalProjects = parseInt(total, 10) || 0;
  const completedProjects = parseInt(completed, 10) || 0;
  const wipProjects = parseInt(wip, 10) || 0;
  const overdueProjects = parseInt(overdue, 10) || 0;

  return {
    totalProjects,
    completedProjects,
    wipProjects,
    notStartedProjects: derivePmjvkNotStartedCount(
      totalProjects,
      completedProjects,
      wipProjects
    ),
    overdueProjects,
  };
};

const reducePmjvkAggregatedStatusOverall = (rows = []) => {
  const totals = rows.reduce(
    (acc, row) => ({
      totalProjects: acc.totalProjects + row.totalProjects,
      completedProjects: acc.completedProjects + row.completedProjects,
      wipProjects: acc.wipProjects + row.wipProjects,
      overdueProjects: acc.overdueProjects + row.overdueProjects,
    }),
    {
      totalProjects: 0,
      completedProjects: 0,
      wipProjects: 0,
      overdueProjects: 0,
    }
  );

  return {
    ...totals,
    notStartedProjects: derivePmjvkNotStartedCount(
      totals.totalProjects,
      totals.completedProjects,
      totals.wipProjects
    ),
  };
};

const VALID_SPECIAL_STATUS_VALUES = [
  "BDP",
  "100 Days",
  "PMO Monitored",
  "Greater than 150cr",
];

const hasFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const parseIsMsdp = (isMsdp) => {
  if (!hasFilterValue(isMsdp)) return false;
  return String(isMsdp).toLowerCase() === "true";
};

const parseGreaterThan150Cr = (greaterThan150Cr) =>
  String(greaterThan150Cr) === "true";

const resolveSpecialStatusFilter = async (specialStatus) => {
  if (!hasFilterValue(specialStatus)) return null;

  const value = String(specialStatus).trim();

  if (!VALID_SPECIAL_STATUS_VALUES.includes(value)) {
    const error = new Error(
      `Invalid specialStatus. Allowed values: ${VALID_SPECIAL_STATUS_VALUES.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  if (value === "Greater than 150cr") {
    return { type: "greaterThan150Cr" };
  }

  const majorInitiativeType = await db.majorInitiativeTypes.findOne({
    where: { name: value },
    attributes: ["Id"],
  });

  if (!majorInitiativeType) {
    const error = new Error(
      `majorInitiativeTypes record not found for specialStatus: ${value}`
    );
    error.statusCode = 400;
    throw error;
  }

  return {
    type: "majorInitiative",
    majorInitiativeTypeId: majorInitiativeType.Id,
  };
};

const getMsdpCondition = (isMsdp, projectAlias = "p") => {
  const startYearCompare = isMsdp ? "<= 2017" : "> 2017";
  return `EXISTS (
    SELECT 1 FROM "financialYears" fy_msdp
    WHERE fy_msdp."Id" = ${projectAlias}."yearApproval"
      AND fy_msdp."startYear" ${startYearCompare}
  )`;
};

const appendPmjvkYearFilter = (
  whereConditions,
  replacements,
  year,
  projectAlias = "p"
) => {
  if (!hasFilterValue(year)) return;

  whereConditions.push(`EXISTS (
    SELECT 1 FROM "financialYears" fy_year
    WHERE fy_year."Id" = ${projectAlias}."yearApproval"
      AND fy_year."startYear" = :filterYear
  )`);
  replacements.filterYear = parseInt(String(year), 10);
};

const PMJVK_APPROVED_REF_STATUS_ID = 1;
const PMJVK_GREATER_THAN_150_CR_COST = 1500000000;

const getPmjvkApprovedProjectCondition = (alias = "p") =>
  `${alias}."refStatusId" = ${PMJVK_APPROVED_REF_STATUS_ID}`;

const getPmjvkMsdpUcCertificateJoinSql = (projectAlias = "p") => `
  INNER JOIN (
    SELECT DISTINCT ON (pmjvk_uc_legacy_id)
      pmjvk_uc_legacy_id,
      total_uc_received,
      total_uc_received_state
    FROM msdp_uc_certificate
    ORDER BY pmjvk_uc_legacy_id, id ASC
  ) muc ON muc.pmjvk_uc_legacy_id = ${projectAlias}."legacyId"
`;

const getPmjvkMsdpUcCertificateExistsCondition = (projectAlias = "p") =>
  `EXISTS (
    SELECT 1
    FROM msdp_uc_certificate muc
    WHERE muc.pmjvk_uc_legacy_id = ${projectAlias}."legacyId"
    ORDER BY muc.id ASC
    LIMIT 1
  )`;

const getPmjvkUcFinancialSelectSql = () => `
  COALESCE(SUM(pfd."centralSupport"), 0) AS "totalCentralSupport",
  COALESCE(SUM(pfd."stateSupport"), 0) AS "totalStateSupport",
  COALESCE(SUM(muc.total_uc_received), 0) AS "total_central_uc_received",
  COALESCE(SUM(muc.total_uc_received_state), 0) AS "total_state_uc_received",
  (COALESCE(SUM(pfd."centralSupport"), 0) - COALESCE(SUM(muc.total_uc_received), 0)) AS "total_central_uc_pending",
  (COALESCE(SUM(pfd."stateSupport"), 0) - COALESCE(SUM(muc.total_uc_received_state), 0)) AS "total_state_uc_pending",
  CASE
    WHEN COALESCE(SUM(pfd."centralSupport"), 0) > 0
    THEN (COALESCE(SUM(muc.total_uc_received), 0) / COALESCE(SUM(pfd."centralSupport"), 0)) * 100
    ELSE 0
  END AS "central_share_utilization_percentage",
  CASE
    WHEN COALESCE(SUM(pfd."stateSupport"), 0) > 0
    THEN (COALESCE(SUM(muc.total_uc_received_state), 0) / COALESCE(SUM(pfd."stateSupport"), 0)) * 100
    ELSE 0
  END AS "state_share_utilization_percentage"
`;

const mapPmjvkUcFinancialFields = (row = {}) => ({
  totalCentralSupport: Number(row.totalCentralSupport || 0),
  totalStateSupport: Number(row.totalStateSupport || 0),
  total_central_uc_received: Number(row.total_central_uc_received || 0),
  total_state_uc_received: Number(row.total_state_uc_received || 0),
  total_central_uc_pending: Number(row.total_central_uc_pending || 0),
  total_state_uc_pending: Number(row.total_state_uc_pending || 0),
  central_share_utilization_percentage: Number(
    row.central_share_utilization_percentage || 0
  ),
  state_share_utilization_percentage: Number(
    row.state_share_utilization_percentage || 0
  ),
});

const reducePmjvkUcFinancialOverall = (rows = []) => {
  const totals = rows.reduce(
    (acc, row) => ({
      totalCentralSupport: acc.totalCentralSupport + row.totalCentralSupport,
      totalStateSupport: acc.totalStateSupport + row.totalStateSupport,
      total_central_uc_received:
        acc.total_central_uc_received + row.total_central_uc_received,
      total_state_uc_received:
        acc.total_state_uc_received + row.total_state_uc_received,
    }),
    {
      totalCentralSupport: 0,
      totalStateSupport: 0,
      total_central_uc_received: 0,
      total_state_uc_received: 0,
    }
  );

  return {
    ...totals,
    total_central_uc_pending:
      totals.totalCentralSupport - totals.total_central_uc_received,
    total_state_uc_pending:
      totals.totalStateSupport - totals.total_state_uc_received,
    central_share_utilization_percentage:
      totals.totalCentralSupport > 0
        ? (totals.total_central_uc_received / totals.totalCentralSupport) * 100
        : 0,
    state_share_utilization_percentage:
      totals.totalStateSupport > 0
        ? (totals.total_state_uc_received / totals.totalStateSupport) * 100
        : 0,
  };
};

/**
 * Temporary backend-only exclusions for pmjvk-dashboard APIs.
 * Remove or extend when UI filters are added.
 */

const PMJVK_TEMPORARY_BACKEND_FILTERS = [
  {
    id: "excludeIay",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."msdpItemsName", '') = 'IAY' OR COALESCE(${alias}."refSubItemsName", '') = 'IAY')`,
  },
  {
    id: "excludeDrinkingWater",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."pqProjectTypeId", '') = '17')`,
  },
  {
    id: "excludeHandPump",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."pqProjectTypeId", '') = '29')`,
  },
  {
    id: "excludeSanitation",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."pqProjectTypeId", '') = '20')`,
  },
  {
    id: "excludeCybergram",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."refSubItemsName", '') = 'Cybergram')`,
  },
];

const getPmjvkTemporaryBackendFiltersSql = (projectAlias = "p") =>
  PMJVK_TEMPORARY_BACKEND_FILTERS.map((filter) =>
    filter.condition(projectAlias)
  ).join(" AND ");

const appendPmjvkTemporaryBackendFilters = (
  whereConditions,
  projectAlias = "p"
) => {
  const temporaryFiltersSql = getPmjvkTemporaryBackendFiltersSql(projectAlias);
  if (temporaryFiltersSql) {
    whereConditions.push(temporaryFiltersSql);
  }
};

const appendPmjvkProjectFilters = (
  whereConditions,
  replacements,
  filters = {},
  projectAlias = "p",
  { includeTemporaryBackendFilters = false } = {}
) => {
  const { year } = filters;
  const isMsdp = parseIsMsdp(filters.isMsdp);

  if (includeTemporaryBackendFilters) {
    appendPmjvkTemporaryBackendFilters(whereConditions, projectAlias);
  }
  whereConditions.push(getPmjvkApprovedProjectCondition(projectAlias));
  whereConditions.push(getMsdpCondition(isMsdp, projectAlias));
  appendPmjvkYearFilter(whereConditions, replacements, year, projectAlias);
};

const buildPmjvkProjectJoinFilter = (
  filters = {},
  projectAlias = "p",
  { includeTemporaryBackendFilters = false } = {}
) => {
  const conditions = [];
  const replacements = {};
  appendPmjvkProjectFilters(
    conditions,
    replacements,
    filters,
    projectAlias,
    { includeTemporaryBackendFilters }
  );
  return {
    joinSql: conditions.join(" AND "),
    replacements,
  };
};

const buildPmjvkAggregatedGeoProjectJoinFilter = (filters = {}, projectAlias = "p") =>
  buildPmjvkProjectJoinFilter(filters, projectAlias, {
    includeTemporaryBackendFilters: true,
  });

const getPmjvkMajorInitiativeTypeIdMap = async () => {
  const records = await db.majorInitiativeTypes.findAll({
    attributes: ["Id", "name"],
  });
  return records.reduce((acc, record) => {
    acc[record.name] = record.Id;
    return acc;
  }, {});
};

const getPmjvkGreaterThan150CrJoinCondition = (projectAlias = "p") =>
  `EXISTS (
    SELECT 1 FROM "projectFinancialDetails" pfd_cost
    WHERE pfd_cost."projectId" = ${projectAlias}."Id"
      AND pfd_cost."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
  )`;

const collectPmjvkDashboardConditions = async (
  filters = {},
  {
    excludeStatusFilter = false,
    excludeSpecialStatusFilter = false,
    includeMsdpUcCertificateJoin = false,
    forGeoJoin = false,
  } = {}
) => {
  const { stateId, districtId, status, aspirationalBlock } = filters;

  if (
    !excludeStatusFilter &&
    hasFilterValue(status) &&
    !VALID_PMJVK_STATUSES.includes(status)
  ) {
    const error = new Error(
      `Invalid status. Allowed values: ${VALID_PMJVK_STATUSES.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const whereConditions = [];
  const replacements = {};

  let filterJoins = `
    LEFT JOIN blocks b_join ON b_join."Id" = p."blockId"
    LEFT JOIN districts d_join ON d_join."Id" = p."districtId"
    LEFT JOIN states s_join ON s_join."Id" = p."stateId"
  `;

  if (aspirationalBlock === "true") {
    filterJoins += ` INNER JOIN blocks b_asp ON b_asp."Id" = p."blockId" AND b_asp."isAspirationalBlock" = true `;
  }

  if (includeMsdpUcCertificateJoin) {
    filterJoins += getPmjvkMsdpUcCertificateJoinSql("p");
  }

  if (hasFilterValue(stateId)) {
    whereConditions.push(`p."stateId" = :stateId`);
    replacements.stateId = stateId;
  }

  if (hasFilterValue(districtId)) {
    whereConditions.push(`p."districtId" = :districtId`);
    replacements.districtId = districtId;
  }

  appendPmjvkProjectFilters(whereConditions, replacements, filters, "p", {
    includeTemporaryBackendFilters: true,
  });

  const resolvedSpecialStatus = excludeSpecialStatusFilter
    ? null
    : await resolveSpecialStatusFilter(filters.specialStatus);

  let requiresFinancialJoin = parseGreaterThan150Cr(filters.greaterThan150Cr);
  const greaterThan150CrCondition = forGeoJoin
    ? getPmjvkGreaterThan150CrJoinCondition("p")
    : `pfd."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}`;

  if (
    !excludeSpecialStatusFilter &&
    resolvedSpecialStatus?.type === "greaterThan150Cr"
  ) {
    requiresFinancialJoin = true;
    whereConditions.push(greaterThan150CrCondition);
  } else if (
    !excludeSpecialStatusFilter &&
    resolvedSpecialStatus?.type === "majorInitiative"
  ) {
    whereConditions.push(`p."majorInitiativeTypeIds" IS NOT NULL`);
    whereConditions.push(
      `:majorInitiativeTypeId = ANY(p."majorInitiativeTypeIds")`
    );
    replacements.majorInitiativeTypeId =
      resolvedSpecialStatus.majorInitiativeTypeId;
  } else if (requiresFinancialJoin) {
    whereConditions.push(greaterThan150CrCondition);
  }

  if (
    !excludeStatusFilter &&
    hasFilterValue(status) &&
    status !== "All"
  ) {
    const statusCondition = getPmjvkStatusFilterCondition(status);
    if (statusCondition) {
      whereConditions.push(statusCondition);
    }
  }

  const financialJoin = requiresFinancialJoin
    ? `LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"`
    : "";

  return {
    whereConditions,
    replacements,
    filterJoins,
    financialJoin,
    requiresFinancialJoin,
  };
};

const buildPmjvkDashboardFilters = async (filters = {}, options = {}) => {
  const { whereConditions, replacements, filterJoins, financialJoin } =
    await collectPmjvkDashboardConditions(filters, options);

  const whereClause =
    whereConditions.length > 0
      ? ` WHERE ${whereConditions.join(" AND ")} `
      : "";

  return { filterJoins, whereClause, replacements, financialJoin };
};

const buildPmjvkGeoAggregatedDashboardFilters = async (filters = {}) => {
  const { whereConditions, replacements, filterJoins } =
    await collectPmjvkDashboardConditions(filters, { forGeoJoin: true });

  return {
    projectJoinSql:
      whereConditions.length > 0 ? whereConditions.join(" AND ") : "TRUE",
    replacements,
    filterJoins,
  };
};

const mapPmjvkProjectListItem = (row, projectUnits = []) => ({
  projectId: row.projectId,
  projectName: row.projectName,
  projectBlockName: row.projectBlockName,
  projectDistrictName: row.projectDistrictName,
  projectStateName: row.projectStateName,
  totalProjectCost: Number(row.totalProjectCost || 0),
  projectUnits,
});

const parseAttachmentsFromRow = (rawAttachments) => {
  if (!rawAttachments) return [];

  const attachments =
    typeof rawAttachments === "string"
      ? JSON.parse(rawAttachments)
      : rawAttachments;

  if (!Array.isArray(attachments)) return [];

  return attachments.map((attachment) => ({
    Id: attachment.Id,
    entityId: attachment.entityId,
    entityType: attachment.entityType,
    attachmentType: attachment.attachmentType,
    name: attachment.name,
    path: attachment.path,
  }));
};

const parseProjectUnitsFromRow = (rawUnits) => {
  if (!rawUnits) return [];

  const units =
    typeof rawUnits === "string" ? JSON.parse(rawUnits) : rawUnits;

  if (!Array.isArray(units)) return [];

  return units.map((unit) => ({
    Id: unit.Id,
    unitId: unit.unitId,
    titleOrProjectName: unit.titleOrProjectName,
    lat: unit.lat != null ? Number(unit.lat) : null,
    lng: unit.lng != null ? Number(unit.lng) : null,
    pincode: unit.pincode != null ? Number(unit.pincode) : null,
    block: unit.block?.Id ? unit.block : null,
    district: unit.district?.Id ? unit.district : null,
    state: unit.state?.Id ? unit.state : null,
    departmentName: unit.departmentName,
    address: unit.address,
    projectDurationMonths:
      unit.projectDurationMonths != null
        ? Number(unit.projectDurationMonths)
        : null,
    attachments: parseAttachmentsFromRow(unit.attachments),
  }));
};

const mapPmjvkStatusCountsRow = (row = {}) => {
  const counts = mapPmjvkAggregatedStatusCounts({
    total: row.totalProjects,
    completed: row.completed,
    wip: row.wip,
    overdue: row.overdue,
  });

  return {
    totalProjects: counts.totalProjects,
    Completed: counts.completedProjects,
    WIP: counts.wipProjects,
    "Not Started": counts.notStartedProjects,
    Overdue: counts.overdueProjects,
  };
};

const mapPmjvkSpecialStatusCountsRow = (row = {}) => ({
  totalProjects: parseInt(row.totalProjects || 0, 10),
  BDP: parseInt(row.bdp || 0, 10),
  "100 Days": parseInt(row.hundredDays || 0, 10),
  "PMO Monitored": parseInt(row.pmoMonitored || 0, 10),
  "Greater than 150cr": parseInt(row.greaterThan150Cr || 0, 10),
});

const getPmjvkDashboard = async (filters = {}) => {
  const statusCountsSql = getPmjvkStatusCountSelectSql("p", { countUnits: true });
  const completedCondition = getPmjvkCompletedCondition("p");

  const pmjvkDashboardFilterOptions = { includeMsdpUcCertificateJoin: true };

  const { filterJoins, whereClause, replacements, financialJoin } =
    await buildPmjvkDashboardFilters(filters, pmjvkDashboardFilterOptions);

  const {
    filterJoins: statusFilterJoins,
    whereClause: statusWhereClause,
    replacements: statusReplacements,
    financialJoin: statusFinancialJoin,
  } = await buildPmjvkDashboardFilters(filters, {
    ...pmjvkDashboardFilterOptions,
    excludeStatusFilter: true,
  });

  const majorInitiativeTypeIds = await getPmjvkMajorInitiativeTypeIdMap();
  const {
    filterJoins: specialStatusFilterJoins,
    whereClause: specialStatusWhereClause,
    replacements: specialStatusReplacements,
  } = await buildPmjvkDashboardFilters(filters, {
    ...pmjvkDashboardFilterOptions,
    excludeSpecialStatusFilter: true,
  });

  const effectiveUnitsExpr = getPmjvkEffectiveUnitsExpr("p");
  const droppedUnitsExpr = getPmjvkDroppedUnitsExpr("p");
  const totalCostExpr = getPmjvkTotalCostExpr("pfd");

  let query = `
    SELECT 
      COUNT(p."Id") AS "totalProjectCount",
      COALESCE(SUM(${effectiveUnitsExpr}), 0) AS "totalUnits",
      COALESCE(SUM(${droppedUnitsExpr}), 0) AS "totalDroppedUnits",
      COALESCE(SUM(CASE WHEN p."pqProjectTypeId" IS NOT NULL AND p."pqProjectTypeId" <> '22' THEN ${effectiveUnitsExpr} ELSE 0 END), 0) AS "infraUnits",
      COALESCE(SUM(CASE WHEN p."pqProjectTypeId" = '22' THEN ${effectiveUnitsExpr} ELSE 0 END), 0) AS "nonInfraUnits",
      COALESCE(SUM(${totalCostExpr}), 0) AS "totalProjectCostSum",
      COALESCE(SUM(CASE WHEN p."pqProjectTypeId" IS NOT NULL AND p."pqProjectTypeId" <> '22' THEN ${totalCostExpr} ELSE 0 END), 0) AS "totalInfraProjectCostSum",
      COALESCE(SUM(CASE WHEN p."pqProjectTypeId" = '22' THEN ${totalCostExpr} ELSE 0 END), 0) AS "totalNonInfraProjectCostSum",
      ${getPmjvkUcFinancialSelectSql()}
    FROM projects p
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
  `;

  query += filterJoins + whereClause;

  const unitsCompletedExpr = getPmjvkUnitsCompletedExpr("p");

  let sectorQuery = `
    SELECT 
      s."Id" AS "sectorId",
      s."name" AS "sectorName",
      COUNT(p."Id") AS "totalProjects",
      COALESCE(SUM(pfd."centralSupport"), 0) AS "centralSupportSum",
      COALESCE(SUM(muc.total_uc_received), 0) AS "totalCentralUcReceivedSum",
      COALESCE(SUM(${unitsCompletedExpr}), 0) AS "totalUnitsCompleted",
      COALESCE(SUM(${effectiveUnitsExpr}), 0) AS "totalEffectiveUnits",
      CASE
        WHEN COALESCE(SUM(pfd."centralSupport"), 0) > 0
        THEN (COALESCE(SUM(muc.total_uc_received), 0) / COALESCE(SUM(pfd."centralSupport"), 0)) * 100
        ELSE 0
      END AS "financialProgressPercent"
    FROM sectors s
    JOIN projects p ON p."sectorId" = s."Id"
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    ${filterJoins}
    ${whereClause}
  `;

  sectorQuery += ` GROUP BY s."Id", s."name" `;

  let blocksQuery = `
    SELECT 
      b_join."Id" AS "blockId",
      b_join."name" AS "blockName",
      d_join."name" AS "districtName",
      s_join."name" AS "stateName",
      b_join."lat" AS "blockLat",
      b_join."lng" AS "blockLong",
      COUNT(p."Id") AS "totalProjects",
      SUM(CASE WHEN ${completedCondition} THEN 1 ELSE 0 END) AS "totalCompletedProjects"
    FROM projects p
    ${financialJoin}
    ${filterJoins}
    ${whereClause}
  `;

  blocksQuery += ` GROUP BY b_join."Id", b_join."name", d_join."name", s_join."name", b_join."lat", b_join."lng" `;

  const statusCountsQuery = `
    SELECT
      COALESCE(SUM(${effectiveUnitsExpr}), 0) AS "totalProjects",
      ${statusCountsSql.completed} AS "completed",
      ${statusCountsSql.wip} AS "wip",
      ${statusCountsSql.overdue} AS "overdue"
    FROM projects p
    ${statusFinancialJoin}
    ${statusFilterJoins}
    ${statusWhereClause}
  `;

  const specialStatusCountsQuery = `
    SELECT
      COALESCE(SUM(${effectiveUnitsExpr}), 0) AS "totalProjects",
      SUM(
        CASE
          WHEN :bdpTypeId IS NOT NULL
            AND :bdpTypeId = ANY(p."majorInitiativeTypeIds")
          THEN ${effectiveUnitsExpr}
          ELSE 0
        END
      ) AS "bdp",
      SUM(
        CASE
          WHEN :hundredDaysTypeId IS NOT NULL
            AND :hundredDaysTypeId = ANY(p."majorInitiativeTypeIds")
          THEN ${effectiveUnitsExpr}
          ELSE 0
        END
      ) AS "hundredDays",
      SUM(
        CASE
          WHEN :pmoMonitoredTypeId IS NOT NULL
            AND :pmoMonitoredTypeId = ANY(p."majorInitiativeTypeIds")
          THEN ${effectiveUnitsExpr}
          ELSE 0
        END
      ) AS "pmoMonitored",
      SUM(
        CASE WHEN COALESCE(pfd."totalProjectCost", 0) > ${PMJVK_GREATER_THAN_150_CR_COST} THEN ${effectiveUnitsExpr} ELSE 0 END
      ) AS "greaterThan150Cr"
    FROM projects p
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    ${specialStatusFilterJoins}
    ${specialStatusWhereClause}
  `;

  const specialStatusCountsReplacements = {
    ...specialStatusReplacements,
    bdpTypeId: majorInitiativeTypeIds.BDP ?? null,
    hundredDaysTypeId: majorInitiativeTypeIds["100 Days"] ?? null,
    pmoMonitoredTypeId: majorInitiativeTypeIds["PMO Monitored"] ?? null,
  };

  const [
    [summary],
    sectorResults,
    blocksResults,
    [statusCountsRow],
    [specialStatusCountsRow],
  ] = await Promise.all([
    db.sequelize.query(query, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(sectorQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(blocksQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(statusCountsQuery, {
      replacements: statusReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(specialStatusCountsQuery, {
      replacements: specialStatusCountsReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  const allProjectsCount = Number(summary?.totalProjectCount || 0);
  const totalUnitsCount = Number(summary?.totalUnits || 0);

  const sectorWiseProgress = (sectorResults || []).map((s) => {
    const totalProjects = Number(s.totalProjects || 0);
    const centralSupportSum = Number(s.centralSupportSum || 0);
    const totalUnitsCompleted = Number(s.totalUnitsCompleted || 0);
    const totalEffectiveUnits = Number(s.totalEffectiveUnits || 0);

    const financialProgressPercent = Number(s.financialProgressPercent || 0);

    const physicalProgressPercent =
      totalEffectiveUnits > 0
        ? (totalUnitsCompleted / totalEffectiveUnits) * 100
        : 0;

    const totalProjectsPercentage = 
      allProjectsCount > 0
        ? (totalProjects / allProjectsCount) * 100
        : 0;

    return {
      sectorId: s.sectorId,
      sectorName: s.sectorName,
      totalProjects,
      totalProjectsPercentage,
      centralSupportSum,
      totalUnitsCompleted,
      totalEffectiveUnits,
      financialProgressPercent,
      physicalProgressPercent,
    };
  });

  const blocksList = (blocksResults || []).map(b => ({
    blockId: b.blockId,
    blockName: b.blockName,
    districtName: b.districtName,
    stateName: b.stateName,
    totalProjects: parseInt(b.totalProjects || 0, 10),
    totalCompletedProjects: parseInt(b.totalCompletedProjects || 0, 10),
    blockLat: b.blockLat,
    blockLong: b.blockLong
  }));

  return {
    totalProjects: totalUnitsCount,
    totalUnits: totalUnitsCount,
    totalDroppedUnits: Number(summary?.totalDroppedUnits || 0),
    infraUnits: Number(summary?.infraUnits || 0),
    nonInfraUnits: Number(summary?.nonInfraUnits || 0),
    totalProjectCostSum: Number(summary?.totalProjectCostSum || 0),
    totalInfraProjectCostSum: Number(summary?.totalInfraProjectCostSum || 0),
    totalNonInfraProjectCostSum: Number(summary?.totalNonInfraProjectCostSum || 0),
    ...mapPmjvkUcFinancialFields(summary),
    statusCounts: mapPmjvkStatusCountsRow(statusCountsRow),
    specialStatusCounts: mapPmjvkSpecialStatusCountsRow(specialStatusCountsRow),
    sectorWiseProgress,
    blocksList,
  };
};

const getPmjvkDashboardProjectUnitsPaginated = async (filters = {}) => {
  const { filterJoins, whereClause, replacements, financialJoin } =
    await buildPmjvkDashboardFilters(filters, {
      includeMsdpUcCertificateJoin: true,
    });

  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000000));
  const offset = (page - 1) * size;

  const listWhereClause = whereClause.trim()
    ? `${whereClause.trim()} AND pud."Id" IS NOT NULL`
    : `WHERE pud."Id" IS NOT NULL`;

  const countQuery = `
    SELECT COUNT(DISTINCT p."Id")::int AS "total"
    FROM projects p
    ${financialJoin}
    ${filterJoins}
    LEFT JOIN "projectUnitDetails" pud
      ON pud."projectId" = p."Id"
    ${listWhereClause}
  `;

  // const listQuery = `
  //   SELECT
  //     p."Id" AS "projectId",
  //     p."projectName",
  //     b_join."name" AS "projectBlockName",
  //     d_join."name" AS "projectDistrictName",
  //     s_join."name" AS "projectStateName",
  //     pfd."totalProjectCost",
  //     b_join."lat" AS "projectLat",
  //     b_join."lng" AS "projectLong",
  //     COALESCE(
  //       json_agg(
  //         json_build_object(
  //           'Id', pud."Id",
  //           'titleOrProjectName', pud."titleOrProjectName",
  //           'lat', pud."lat",
  //           'lng', pud."lng",
  //           'pincode', pud."pincode",
  //           'block',
  //             CASE
  //               WHEN ub."Id" IS NOT NULL THEN json_build_object('Id', ub."Id", 'name', ub."name")
  //               ELSE NULL
  //             END,
  //           'district',
  //             CASE
  //               WHEN ud."Id" IS NOT NULL THEN json_build_object('Id', ud."Id", 'name', ud."name")
  //               ELSE NULL
  //             END,
  //           'state',
  //             CASE
  //               WHEN us."Id" IS NOT NULL THEN json_build_object('Id', us."Id", 'name', us."name")
  //               ELSE NULL
  //             END,
  //           'departmentName', pud."departmentName",
  //           'address', pud."address",
  //           'projectDurationMonths', pud."projectDurationMonths"
  //         )
  //         ORDER BY pud."createdAt" ASC
  //       ) FILTER (WHERE pud."Id" IS NOT NULL),
  //       '[]'::json
  //     ) AS "projectUnits"
  //   FROM projects p
  //   LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
  //   ${filterJoins}
  //   LEFT JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
  //   LEFT JOIN blocks ub ON ub."Id" = pud."blockId"
  //   LEFT JOIN districts ud ON ud."Id" = ub."districtId"
  //   LEFT JOIN states us ON us."Id" = ud."stateId"
  //   ${whereClause}
  //   GROUP BY
  //     p."Id",
  //     p."projectName",
  //     b_join."name",
  //     d_join."name",
  //     s_join."name",
  //     pfd."totalProjectCost",
  //     b_join."lat",
  //     b_join."lng",
  //     p."createdAt"
  //   ORDER BY p."createdAt" DESC
  //   LIMIT :limit OFFSET :offset
  // `;
const listQuery = `
  SELECT
    p."Id" AS "projectId",
    p."projectName",
    b_join."name" AS "projectBlockName",
    d_join."name" AS "projectDistrictName",
    s_join."name" AS "projectStateName",
    pfd."totalProjectCost",

    COALESCE(
      json_agg(
        json_build_object(
          'Id', pud."Id",
          'unitId', pud."unitId",
          'titleOrProjectName', pud."titleOrProjectName",
          'lat', pud."lat",
          'lng', pud."lng",
          'pincode', pud."pincode",

          'block',
            CASE
              WHEN ub."Id" IS NOT NULL
              THEN json_build_object(
                'Id', ub."Id",
                'name', ub."name"
              )
              ELSE NULL
            END,

          'district',
            CASE
              WHEN ud."Id" IS NOT NULL
              THEN json_build_object(
                'Id', ud."Id",
                'name', ud."name"
              )
              ELSE NULL
            END,

          'state',
            CASE
              WHEN us."Id" IS NOT NULL
              THEN json_build_object(
                'Id', us."Id",
                'name', us."name"
              )
              ELSE NULL
            END,

          'departmentName', pud."departmentName",
          'address', pud."address",
          'projectDurationMonths', pud."projectDurationMonths",

          'attachments', COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'Id', att."Id",
                  'entityId', att."entityId",
                  'entityType', att."entityType",
                  'attachmentType', att."attachmentType",
                  'name', att."name",
                  'path', att."path"
                )
                ORDER BY att."createdAt" ASC, att."name" ASC
              )
              FROM attachments att
              WHERE att."entityId" = pud."Id"
                AND att."entityType" = 'PROJECT_UNIT_IMAGE'
            ),
            '[]'::json
          )
        )
        ORDER BY pud."createdAt" ASC
      ) FILTER (WHERE pud."Id" IS NOT NULL),
      '[]'::json
    ) AS "projectUnits"

  FROM projects p

  LEFT JOIN "projectFinancialDetails" pfd
    ON pfd."projectId" = p."Id"

  ${filterJoins}

  LEFT JOIN "projectUnitDetails" pud
    ON pud."projectId" = p."Id"

  LEFT JOIN blocks ub
    ON ub."Id" = pud."blockId"

  LEFT JOIN districts ud
    ON ud."Id" = ub."districtId"

  LEFT JOIN states us
    ON us."Id" = ud."stateId"

  ${listWhereClause}

  GROUP BY
    p."Id",
    p."projectName",
    b_join."name",
    d_join."name",
    s_join."name",
    pfd."totalProjectCost",
    b_join."lat",
    b_join."lng",
    p."createdAt"

  ORDER BY p."createdAt" DESC

  LIMIT :limit OFFSET :offset
`;
  const queryReplacements = { ...replacements, limit: size, offset };

  const [countRows, listResults] = await Promise.all([
    db.sequelize.query(countQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(listQuery, {
      replacements: queryReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  const total = Number(countRows[0]?.total || 0);

  const projectsList = (listResults || []).map((row) =>
    mapPmjvkProjectListItem(row, parseProjectUnitsFromRow(row.projectUnits))
  );

  return {
    projectsList,
    pagination: {
      total,
      page,
      size,
      totalPages: total > 0 ? Math.ceil(total / size) : 0,
    },
  };
};

const pmjvkWhereClauseToExistsAnd = (whereClause) => {
  const trimmed = whereClause.trim();
  if (!trimmed) return "";
  return trimmed.replace(/^\s*WHERE\s+/i, " AND ");
};

const getPmjvkDashboardHeaderData = async (filters = {}) => {
  const { filterJoins, whereClause, replacements, financialJoin } =
    await buildPmjvkDashboardFilters(filters, {
      includeMsdpUcCertificateJoin: true,
    });
  const existsAnd = pmjvkWhereClauseToExistsAnd(whereClause);

  const blockQuery = `
    SELECT COUNT(DISTINCT b."Id") AS "count"
    FROM blocks b
    WHERE b."isAspirationalBlock" = true
      AND EXISTS (
        SELECT 1 FROM projects p
        ${financialJoin}
        ${filterJoins}
        WHERE p."blockId" = b."Id"
        ${existsAnd}
      )
  `;

  const completedCondition = getPmjvkCompletedCondition("p");

  const projectQuery = `
    SELECT 
      COUNT(*) AS "totalProjects",
      SUM(CASE WHEN ${completedCondition} THEN 1 ELSE 0 END) AS "numberOfCompletedProjects",
      COALESCE(SUM(COALESCE(p."likelyNumberOfBeneficaries", 0)), 0) AS "totalBeneficiaries"
    FROM projects p
    ${financialJoin}
    ${filterJoins}
    ${whereClause}
  `;

  const [blockResult, projectResult] = await Promise.all([
    db.sequelize.query(blockQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(projectQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  return {
    numberOfAspirationalBlocks: parseInt(blockResult[0]?.count || 0, 10),
    numberOfCompletedProjects: parseInt(projectResult[0]?.numberOfCompletedProjects || 0, 10),
    totalProjects: parseInt(projectResult[0]?.totalProjects || 0, 10),
    totalBeneficiaries: Number(projectResult[0]?.totalBeneficiaries || 0),
  };
};

const getPmjvkStatewiseStatusCounts = async (filters = {}) => {
  const { projectJoinSql, replacements, filterJoins } =
    await buildPmjvkGeoAggregatedDashboardFilters(filters);
  const statusCountsSql = getPmjvkStatusCountSelectSql("p", { countUnits: true });
  const effectiveUnitsExpr = getPmjvkEffectiveUnitsExpr("p");

  const query = `
    SELECT 
      s.name AS "stateName",
      s."Id" AS "stateId",
      COALESCE(SUM(${effectiveUnitsExpr}), 0) AS "totalProjects",
      ${statusCountsSql.completed} AS "completedProjects",
      ${statusCountsSql.wip} AS "wipProjects",
      ${statusCountsSql.overdue} AS "overdueProjects",
      ${getPmjvkUcFinancialSelectSql()}
    FROM states s
    LEFT JOIN projects p
      ${filterJoins}
      INNER JOIN (
        SELECT DISTINCT ON (pmjvk_uc_legacy_id)
          pmjvk_uc_legacy_id,
          total_uc_received,
          total_uc_received_state
        FROM msdp_uc_certificate
        ORDER BY pmjvk_uc_legacy_id, id ASC
      ) muc ON muc.pmjvk_uc_legacy_id = p."legacyId"
      ON p."stateId" = s."Id"
     AND (${projectJoinSql})
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    GROUP BY s."Id", s.name
    ORDER BY s.name ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const stateWise = results.map((row) => ({
    stateName: row.stateName,
    stateId: row.stateId,
    ...mapPmjvkAggregatedStatusCounts({
      total: row.totalProjects,
      completed: row.completedProjects,
      wip: row.wipProjects,
      overdue: row.overdueProjects,
    }),
    ...mapPmjvkUcFinancialFields(row),
  }));

  return {
    overall: {
      ...reducePmjvkAggregatedStatusOverall(stateWise),
      ...reducePmjvkUcFinancialOverall(stateWise),
    },
    stateWise,
  };
};

const getPmjvkDistrictwiseStatusCounts = async (filters = {}) => {
  const { stateId } = filters;
  const { projectJoinSql, replacements, filterJoins } =
    await buildPmjvkGeoAggregatedDashboardFilters(filters);
  const statusCountsSql = getPmjvkStatusCountSelectSql("p");

  const geoWhereConditions = [];
  if (hasFilterValue(stateId)) {
    geoWhereConditions.push(`d."stateId" = :stateId`);
    replacements.stateId = stateId;
  }

  const geoWhereClause =
    geoWhereConditions.length > 0
      ? ` WHERE ${geoWhereConditions.join(" AND ")} `
      : "";

  const query = `
    SELECT 
      d.name AS "districtName",
      d."Id" AS "districtId",
      COUNT(p."Id") AS "totalProjects",
      ${statusCountsSql.completed} AS "completedProjects",
      ${statusCountsSql.wip} AS "wipProjects",
      ${statusCountsSql.overdue} AS "overdueProjects",
      ${getPmjvkUcFinancialSelectSql()}
    FROM districts d
    LEFT JOIN projects p
      ${filterJoins}
      INNER JOIN (
        SELECT DISTINCT ON (pmjvk_uc_legacy_id)
          pmjvk_uc_legacy_id,
          total_uc_received,
          total_uc_received_state
        FROM msdp_uc_certificate
        ORDER BY pmjvk_uc_legacy_id, id ASC
      ) muc ON muc.pmjvk_uc_legacy_id = p."legacyId"
      ON p."districtId" = d."Id"
     AND (${projectJoinSql})
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    ${geoWhereClause}
    GROUP BY d."Id", d.name
    ORDER BY d.name ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const districtWise = results.map((row) => ({
    districtName: row.districtName,
    districtId: row.districtId,
    ...mapPmjvkAggregatedStatusCounts({
      total: row.totalProjects,
      completed: row.completedProjects,
      wip: row.wipProjects,
      overdue: row.overdueProjects,
    }),
    ...mapPmjvkUcFinancialFields(row),
  }));

  return {
    overall: {
      ...reducePmjvkAggregatedStatusOverall(districtWise),
      ...reducePmjvkUcFinancialOverall(districtWise),
    },
    districtWise,
  };
};

const getPmjvkYearwiseStatusCounts = async (filters = {}) => {
  const { stateId } = filters;

  const replacements = {};
  const whereConditions = [];

  if (hasFilterValue(stateId)) {
    whereConditions.push(`p."stateId" = :stateId`);
    replacements.stateId = stateId;
  }

  appendPmjvkProjectFilters(whereConditions, replacements, filters, "p", {
    includeTemporaryBackendFilters: true,
  });

  const whereClause =
    whereConditions.length > 0
      ? ` WHERE ${whereConditions.join(" AND ")} `
      : "";

  const statusCountsSql = getPmjvkStatusCountSelectSql("p");

  const query = `
    SELECT 
      fy."startYear"::TEXT AS "year",
      COUNT(p."Id") AS "totalProjects",
      ${statusCountsSql.completed} AS "completedProjects",
      ${statusCountsSql.wip} AS "wipProjects",
      ${statusCountsSql.overdue} AS "overdueProjects"
    FROM projects p
    INNER JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
    ${getPmjvkMsdpUcCertificateJoinSql("p")}
    ${whereClause}
    GROUP BY fy."startYear"
    ORDER BY fy."startYear" DESC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const yearWise = results.map((row) => ({
    year: row.year,
    ...mapPmjvkAggregatedStatusCounts({
      total: row.totalProjects,
      completed: row.completedProjects,
      wip: row.wipProjects,
      overdue: row.overdueProjects,
    }),
  }));

  return {
    overall: reducePmjvkAggregatedStatusOverall(yearWise),
    yearWise,
  };
};

const getPmjvkStatewiseAspirationalBlockCounts = async () => {
  const query = `
    SELECT 
      s.name AS "stateName",
      s."Id" AS "stateId",
      COUNT(b."Id") AS "aspirationalBlockCount"
    FROM states s
    LEFT JOIN districts d ON d."stateId" = s."Id"
    LEFT JOIN blocks b ON b."districtId" = d."Id" AND b."isAspirationalBlock" = true
    GROUP BY s."Id", s.name
    ORDER BY s.name ASC
  `;

  const results = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  return results.map(row => ({
    stateName: row.stateName,
    stateId: row.stateId,
    aspirationalBlockCount: parseInt(row.aspirationalBlockCount || 0, 10)
  }));
};

const getPmjvkStatewiseCentralRelease = async (filters = {}) => {
  const { joinSql, replacements } =
    buildPmjvkAggregatedGeoProjectJoinFilter(filters);

  const query = `
    SELECT 
      s.name AS "stateName",
      s."Id" AS "stateId",
      COALESCE(SUM(pfd."total_central_release"), 0) AS "totalCentralRelease"
    FROM states s
    LEFT JOIN projects p ON p."stateId" = s."Id" AND (${joinSql})
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    GROUP BY s."Id", s.name
    ORDER BY "totalCentralRelease" DESC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  return results.map(row => ({
    stateName: row.stateName,
    stateId: row.stateId,
    totalCentralRelease: Number(row.totalCentralRelease || 0)
  }));
};

const getPmjvkStatewiseUtilization = async (filters = {}) => {
  const { projectJoinSql, replacements, filterJoins } =
    await buildPmjvkGeoAggregatedDashboardFilters(filters);

  const query = `
    SELECT 
      s."Id" AS "stateId",
      s.name AS "stateName",
      ${getPmjvkUcFinancialSelectSql()}
    FROM states s
    LEFT JOIN projects p
      ${filterJoins}
      INNER JOIN (
        SELECT DISTINCT ON (pmjvk_uc_legacy_id)
          pmjvk_uc_legacy_id,
          total_uc_received,
          total_uc_received_state
        FROM msdp_uc_certificate
        ORDER BY pmjvk_uc_legacy_id, id ASC
      ) muc ON muc.pmjvk_uc_legacy_id = p."legacyId"
      ON p."stateId" = s."Id"
     AND (${projectJoinSql})
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    GROUP BY s."Id", s.name
    ORDER BY s.name ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  return results.map((row) => ({
    stateId: row.stateId,
    stateName: row.stateName,
    ...mapPmjvkUcFinancialFields(row),
  }));
};

const mapPmjvkBlockListRow = (row) => ({
  blockId: row.blockId,
  name: row.name,
  blockCode: row.blockCode,
  abpCode: row.abpCode,
  lat: row.lat != null ? Number(row.lat) : null,
  lng: row.lng != null ? Number(row.lng) : null,
  blockDistrictName: row.blockDistrictName,
  blockStateName: row.blockStateName,
  totalProjects: parseInt(row.totalProjects || 0, 10),
  totalCompletedProjects: parseInt(row.totalCompletedProjects || 0, 10),
});

const getPmjvkBlockCounts = async (filters = {}) => {
  const { stateId, districtId } = filters;
  const replacements = {};
  const whereConditions = [];
  const completedCondition = getPmjvkCompletedCondition("p");

  const fromClause = `
    FROM blocks b
    INNER JOIN districts d ON d."Id" = b."districtId"
    INNER JOIN states s ON s."Id" = d."stateId"
    LEFT JOIN (
      SELECT
        p."blockId",
        COUNT(p."Id")::int AS "totalProjects",
        SUM(CASE WHEN ${completedCondition} THEN 1 ELSE 0 END)::int AS "totalCompletedProjects"
      FROM projects p
      WHERE p."blockId" IS NOT NULL
      GROUP BY p."blockId"
    ) block_projects ON block_projects."blockId" = b."Id"
  `;

  if (hasFilterValue(districtId)) {
    whereConditions.push(`b."districtId" = :districtId`);
    replacements.districtId = districtId;
  } else if (hasFilterValue(stateId)) {
    whereConditions.push(`d."stateId" = :stateId`);
    replacements.stateId = stateId;
  }

  const whereClause =
    whereConditions.length > 0
      ? ` WHERE ${whereConditions.join(" AND ")} `
      : "";

  const aspirationalWhereClause =
    whereConditions.length > 0
      ? ` WHERE ${whereConditions.join(" AND ")} AND b."isAspirationalBlock" = true `
      : ` WHERE b."isAspirationalBlock" = true `;

  const blockListSelect = `
    SELECT
      b."Id" AS "blockId",
      b."name",
      b."blockCode",
      b."abpCode",
      b."lat",
      b."lng",
      d."name" AS "blockDistrictName",
      s."name" AS "blockStateName",
      COALESCE(block_projects."totalProjects", 0) AS "totalProjects",
      COALESCE(block_projects."totalCompletedProjects", 0) AS "totalCompletedProjects"
    ${fromClause}
  `;

  const countQuery = `
    SELECT
      COUNT(b."Id")::int AS "totalBlocks",
      COALESCE(SUM(CASE WHEN b."isAspirationalBlock" = true THEN 1 ELSE 0 END), 0)::int AS "totalAspirationalBlocks"
    ${fromClause}
    ${whereClause}
  `;

  const blocksListQuery = `
    ${blockListSelect}
    ${whereClause}
    ORDER BY b."name" ASC
  `;

  const aspirationalBlocksListQuery = `
    ${blockListSelect}
    ${aspirationalWhereClause}
    ORDER BY b."name" ASC
  `;

  const queryOptions = {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  };

  const [countRow, blocksListRows, aspirationalBlocksListRows] =
    await Promise.all([
      db.sequelize.query(countQuery, queryOptions),
      db.sequelize.query(blocksListQuery, queryOptions),
      db.sequelize.query(aspirationalBlocksListQuery, queryOptions),
    ]);

  const row = countRow[0];

  return {
    totalBlocks: parseInt(row?.totalBlocks || 0, 10),
    totalAspirationalBlocks: parseInt(row?.totalAspirationalBlocks || 0, 10),
    blocksList: (blocksListRows || []).map(mapPmjvkBlockListRow),
    aspirationalBlocksList: (aspirationalBlocksListRows || []).map(
      mapPmjvkBlockListRow
    ),
  };
};

const withCaching = (fn, name, ttl = 600) => {
  return async (...args) => {
    const params = args[0] || {};
    const cacheKey = getCacheKey(name, params);
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const result = await fn(...args);
    await redisService.set(cacheKey, result, ttl);
    return result;
  };
};

module.exports = {
  getDashboard: withCaching(getDashboard, "getDashboard"),
  getFinancialSummary: withCaching(getFinancialSummary, "getFinancialSummary"),
  getProjectTypeStateSummary: withCaching(getProjectTypeStateSummary, "getProjectTypeStateSummary"),
  getHomepageData: withCaching(getHomepageData, "getHomepageData"),
  getPmjvkDashboard: withCaching(getPmjvkDashboard, "getPmjvkDashboard"),
  getPmjvkDashboardProjectUnitsPaginated: withCaching(getPmjvkDashboardProjectUnitsPaginated, "getPmjvkDashboardProjectUnitsPaginated"),
  getPmjvkDashboardHeaderData: withCaching(getPmjvkDashboardHeaderData, "getPmjvkDashboardHeaderData"),
  getPmjvkStatewiseStatusCounts: withCaching(getPmjvkStatewiseStatusCounts, "getPmjvkStatewiseStatusCounts"),
  getPmjvkDistrictwiseStatusCounts: withCaching(getPmjvkDistrictwiseStatusCounts, "getPmjvkDistrictwiseStatusCounts"),
  getPmjvkYearwiseStatusCounts: withCaching(getPmjvkYearwiseStatusCounts, "getPmjvkYearwiseStatusCounts"),
  getPmjvkStatewiseAspirationalBlockCounts: withCaching(getPmjvkStatewiseAspirationalBlockCounts, "getPmjvkStatewiseAspirationalBlockCounts"),
  getPmjvkStatewiseCentralRelease: withCaching(getPmjvkStatewiseCentralRelease, "getPmjvkStatewiseCentralRelease"),
  getPmjvkStatewiseUtilization: withCaching(getPmjvkStatewiseUtilization, "getPmjvkStatewiseUtilization"),
  getPmjvkBlockCounts: withCaching(getPmjvkBlockCounts, "getPmjvkBlockCounts"),
  VALID_PMJVK_STATUSES,
};

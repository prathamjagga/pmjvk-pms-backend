"use strict";
const db = require("../models");
const sequelize = db.sequelize;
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
 *  3. Sector-wise project distribution......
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

  const query = `
    WITH ucl_agg AS (
      SELECT
        ucl.id       AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(so.id)          AS sector_old_id,
        MIN(so.sector_name) AS sector_name,
        SUM(ucl.total_cost) AS total_cost
      FROM pmjvk_uc_legacy ucl
      LEFT JOIN sectors_old so ON so.id = ucl.msdp_sector_id
      WHERE ucl.ref_status_id = 1
        AND ucl.is_deleted = 0
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code
    )
    SELECT
      sector_name        AS "sectorName",
      COUNT(*)           AS "count",
      SUM(total_cost)    AS "totalProjectCost"
    FROM ucl_agg
    WHERE sector_name IS NOT NULL
    GROUP BY sector_name
    ORDER BY "totalProjectCost" DESC
  `;

  const sectorRows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdByName = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const totalProjectCostAll = sectorRows.reduce(
    (sum, row) => sum + (parseFloat(row.totalProjectCost) || 0),
    0
  );

  return sectorRows.map((row) => {
      const count = parseInt(row.count, 10) || 0;
      const totalProjectCost = parseFloat(row.totalProjectCost) || 0;
      const nameKey = (row.sectorName || "").toUpperCase().trim();
      const sectorId = sectorIdByName[nameKey]
        || (nameKey === "ANIMAL HUSBANDRY" ? sectorIdByName["ANIMAL HUSBANDARY"] : null)
        || null;
      const percentage =
        totalProjects > 0
          ? Math.round((count / totalProjects) * 10000) / 100
          : 0;
      const costPercentage =
        totalProjectCostAll > 0
          ? Math.round((totalProjectCost / totalProjectCostAll) * 10000) / 100
          : 0;
      return {
        sectorId: sectorId || null,
        name: row.sectorName,
        count,
        percentage,
        totalProjectCost,
        costPercentage,
      };
    });
};

const VALID_PMJVK_STATUSES = [
  "Completed",
  "WIP",
  "All",
  "Not Started",
  "Overdue",
];

const PMJVK_UNIT_ALIAS = "pud";
const PMJVK_PROJECT_ALIAS = "p";

const getPmjvkNotDeletedUnitCondition = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."isDeleted", 0) != 1`;

const getPmjvkBaseFromSql = () => `FROM "projectUnitDetails" pud`;

const getPmjvkUnitCostExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."unitCost", 0)::numeric`;

const getPmjvkUnitCentralShareExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."centralShare", 0)::numeric`;

const getPmjvkUnitStateShareExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."stateShare", 0)::numeric`;

const getPmjvkUnitFinancialSumExpr = (expr, whenConditions = []) => {
  const whenPrefix = getPmjvkCaseWhenPrefix(whenConditions);
  if (!whenPrefix) {
    return `COALESCE(SUM(${expr}), 0)`;
  }
  return `COALESCE(SUM(CASE WHEN ${whenPrefix}TRUE THEN ${expr} ELSE 0 END), 0)`;
};

const getPmjvkInfraNonInfraUnitCostSumExpr = (
  pqCondition,
  whenConditions = []
) => {
  const whenPrefix = getPmjvkCaseWhenPrefix(whenConditions);
  const unitCost = getPmjvkUnitCostExpr();
  return `COALESCE(SUM(CASE WHEN ${whenPrefix}${pqCondition} THEN ${unitCost} ELSE 0 END), 0)`;
};

const getPmjvkUnitFinancialSelectSql = (whenConditions = []) => {
  const unitCost = getPmjvkUnitCostExpr();
  const centralShare = getPmjvkUnitCentralShareExpr();
  const stateShare = getPmjvkUnitStateShareExpr();

  return `
  ${getPmjvkUnitFinancialSumExpr(unitCost, whenConditions)} AS "totalProjectCostForUnits",
  ${getPmjvkInfraNonInfraUnitCostSumExpr(
    getPmjvkInfraPqProjectTypeCondition(),
    whenConditions
  )} AS "totalInfraProjectCostSumForUnits",
  ${getPmjvkInfraNonInfraUnitCostSumExpr(
    getPmjvkNonInfraPqProjectTypeCondition(),
    whenConditions
  )} AS "totalNonInfraProjectCostSumForUnits",
  ${getPmjvkUnitFinancialSumExpr(centralShare, whenConditions)} AS "totalCentralSupportForUnits",
  ${getPmjvkUnitFinancialSumExpr(stateShare, whenConditions)} AS "totalStateSupportForUnits"`;
};

const getPmjvkDroppedUnitsExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."droppedUnit", 0)::numeric`;

const getPmjvkUnitsCompletedExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."noOfUnitsCompleted", 0)::numeric`;

const getPmjvkUnitsWorkInProgressExpr = (alias = PMJVK_UNIT_ALIAS) =>
  `COALESCE(${alias}."noOfUnitsWorkInProgress", 0)::numeric`;

const getPmjvkCompletedCondition = (alias = PMJVK_UNIT_ALIAS) =>
  `${getPmjvkUnitsCompletedExpr(alias)} > 0`;

const getPmjvkWipCondition = (alias = PMJVK_UNIT_ALIAS) =>
  `${getPmjvkUnitsWorkInProgressExpr(alias)} > 0`;

const getPmjvkDerivedNotStartedFilterCondition = (alias = PMJVK_UNIT_ALIAS) => {
  const completed = getPmjvkCompletedCondition(alias);
  const wip = getPmjvkWipCondition(alias);
  return `NOT (${completed}) AND NOT (${wip})`;
};

const getPmjvkStatusFilterCondition = (
  status,
  unitAlias = PMJVK_UNIT_ALIAS
) => {
  if (status === "Completed") return getPmjvkCompletedCondition(unitAlias);
  if (status === "WIP") return getPmjvkWipCondition(unitAlias);
  if (status === "Not Started")
    return getPmjvkDerivedNotStartedFilterCondition(unitAlias);
  if (status === "Overdue") return "FALSE";
  return null;
};

const derivePmjvkNotStartedCount = (total, completed, wip) =>
  Math.max(0, Number(total) - Number(completed) - Number(wip));

const getPmjvkStatusCountSelectSql = (
  unitAlias = PMJVK_UNIT_ALIAS,
  { requireProjectMatch = false } = {}
) => {
  const completed = getPmjvkCompletedCondition(unitAlias);
  const wip = getPmjvkWipCondition(unitAlias);
  const unitsCompleted = getPmjvkUnitsCompletedExpr(unitAlias);
  const unitsWorkInProgress = getPmjvkUnitsWorkInProgressExpr(unitAlias);
  const projectMatch = requireProjectMatch ? `p."Id" IS NOT NULL AND ` : "";
  return {
    completed: `SUM(CASE WHEN ${projectMatch}${completed} THEN ${unitsCompleted} ELSE 0 END)`,
    wip: `SUM(CASE WHEN ${projectMatch}${wip} THEN ${unitsWorkInProgress} ELSE 0 END)`,
    overdue: "0",
  };
};

const isPmjvkActiveStatusFilter = (statusFilter) =>
  hasFilterValue(statusFilter) && statusFilter !== "All";

const normalizePmjvkStatusCountsForFilter = (counts = {}, statusFilter) => {
  if (!isPmjvkActiveStatusFilter(statusFilter)) return counts;

  const totalProjects = Number(counts.totalProjects) || 0;

  if (statusFilter === "Completed") {
    return {
      ...counts,
      completedProjects: Number(counts.completedProjects) || 0,
      wipProjects: 0,
      notStartedProjects: 0,
      overdueProjects: 0,
    };
  }

  if (statusFilter === "WIP") {
    return {
      ...counts,
      completedProjects: 0,
      wipProjects: Number(counts.wipProjects) || 0,
      notStartedProjects: 0,
      overdueProjects: 0,
    };
  }

  if (statusFilter === "Not Started") {
    return {
      ...counts,
      completedProjects: 0,
      wipProjects: 0,
      notStartedProjects:
        Number(counts.notStartedProjects) ||
        derivePmjvkNotStartedCount(
          totalProjects,
          counts.completedProjects,
          counts.wipProjects
        ),
      overdueProjects: 0,
    };
  }

  if (statusFilter === "Overdue") {
    return {
      ...counts,
      completedProjects: 0,
      wipProjects: 0,
      notStartedProjects: 0,
      overdueProjects: 0,
    };
  }

  return counts;
};

const getPmjvkCaseWhenPrefix = (conditions = []) => {
  const activeConditions = conditions.filter(Boolean);
  return activeConditions.length ? `${activeConditions.join(" AND ")} AND ` : "";
};

const getPmjvkMatchedUnitCountSql = (
  requireProjectMatch = false,
  { geoTagged = null, whenConditions = [] } = {}
) => {
  const whenPrefix = getPmjvkCaseWhenPrefix(whenConditions);
  const projectMatch = requireProjectMatch ? `p."Id" IS NOT NULL AND ` : "";
  const geoMatch =
    geoTagged === true
      ? ` AND pud."lat" IS NOT NULL AND pud."lng" IS NOT NULL`
      : geoTagged === false
        ? ` AND (pud."lat" IS NULL OR pud."lng" IS NULL)`
        : "";
  return `COALESCE(SUM(CASE WHEN ${whenPrefix}${projectMatch}pud."Id" = pud_primary."primaryUnitId"${geoMatch} THEN COALESCE(p."nUnits", 0) ELSE 0 END), 0)`;
};

const getPmjvkPrimaryUnitJoinSql = () => `
  LEFT JOIN (
    SELECT DISTINCT ON ("projectId")
      "Id" AS "primaryUnitId",
      "projectId"
    FROM "projectUnitDetails"
    WHERE COALESCE("isDeleted", 0) != 1
    ORDER BY "projectId", "Id" ASC
  ) pud_primary ON pud_primary."projectId" = p."Id"
`;

const getPmjvkProjectFinancialDedupExpr = (expr, whenConditions = []) => {
  const whenPrefix = getPmjvkCaseWhenPrefix(whenConditions);
  return `CASE WHEN ${whenPrefix}pud."Id" = pud_primary."primaryUnitId" THEN (${expr}) ELSE 0 END`;
};

const getPmjvkUnitGeoJoinsSql = () => `
  LEFT JOIN blocks b_join ON b_join."Id" = pud."blockId"
  LEFT JOIN districts d_join ON d_join."Id" = pud."districtId"
  LEFT JOIN states s_join ON s_join."Id" = pud."stateId"
`;

const getPmjvkProjectUnitJoinSql = () =>
  `INNER JOIN projects p ON p."Id" = pud."projectId"`;

const PMJVK_PQ_PROJECT_TYPE_ALIAS = "ppt";

const PMJVK_PQ_PROJECT_TYPE_NAMES = {
  DRINKING_WATER: "Drinking Water",
  HAND_PUMP: "HandPump",
  SANITATION: "Sanitation Projects",
  NON_INFRA: "Non Civil works- Bicycle/ furniture/ Equipment/ Training",
};

const PMJVK_EXCLUDED_PQ_PROJECT_TYPE_NAMES = [
  PMJVK_PQ_PROJECT_TYPE_NAMES.DRINKING_WATER,
  PMJVK_PQ_PROJECT_TYPE_NAMES.HAND_PUMP,
  PMJVK_PQ_PROJECT_TYPE_NAMES.SANITATION,
];

const getPmjvkPqProjectTypeJoinSql = (
  projectAlias = "p",
  pqProjectTypeAlias = PMJVK_PQ_PROJECT_TYPE_ALIAS
) => `
  LEFT JOIN "pqProjectTypes" ${pqProjectTypeAlias} ON ${pqProjectTypeAlias}."Id" = ${projectAlias}."pqProjectTypeId"
`;

const getPmjvkExcludedPqProjectTypeNamesCondition = (
  pqProjectTypeAlias = PMJVK_PQ_PROJECT_TYPE_ALIAS
) => {
  const namesList = PMJVK_EXCLUDED_PQ_PROJECT_TYPE_NAMES.map(
    (name) => `'${name.replace(/'/g, "''")}'`
  ).join(", ");
  return `COALESCE(${pqProjectTypeAlias}."name", '') NOT IN (${namesList})`;
};

const getPmjvkProjectsWithPqProjectTypeJoinSubquerySql = (
  projectAlias = "p",
  pqProjectTypeAlias = PMJVK_PQ_PROJECT_TYPE_ALIAS
) => `(
  SELECT ${projectAlias}.*
  FROM projects ${projectAlias}
  ${getPmjvkPqProjectTypeJoinSql(projectAlias, pqProjectTypeAlias)}
  WHERE ${getPmjvkExcludedPqProjectTypeNamesCondition(pqProjectTypeAlias)}
)`;

const getPmjvkGeoAggregatedProjectJoinSql = (
  filters = {},
  projectAlias = "p"
) =>
  shouldApplyPmjvkTemporaryBackendFilters(filters)
    ? getPmjvkProjectsWithPqProjectTypeJoinSubquerySql(projectAlias)
    : "projects";

const getPmjvkNonInfraPqProjectTypeCondition = (
  pqProjectTypeAlias = PMJVK_PQ_PROJECT_TYPE_ALIAS
) =>
  `${pqProjectTypeAlias}."name" = '${PMJVK_PQ_PROJECT_TYPE_NAMES.NON_INFRA.replace(/'/g, "''")}'`;

const getPmjvkInfraPqProjectTypeCondition = (
  pqProjectTypeAlias = PMJVK_PQ_PROJECT_TYPE_ALIAS
) =>
  `${pqProjectTypeAlias}."name" IS NOT NULL AND ${pqProjectTypeAlias}."name" <> '${PMJVK_PQ_PROJECT_TYPE_NAMES.NON_INFRA.replace(/'/g, "''")}'`;

const getPmjvkCoreUnitJoinsSql = () => `
  ${getPmjvkProjectUnitJoinSql()}
  ${getPmjvkPqProjectTypeJoinSql()}
`;

const getPmjvkBaseUnitJoinsSql = () => `
  ${getPmjvkCoreUnitJoinsSql()}
  ${getPmjvkUnitGeoJoinsSql()}
`;

const mapPmjvkAggregatedStatusCounts = (
  { total = 0, completed = 0, wip = 0, overdue = 0 } = {},
  statusFilter
) => {
  const totalProjects = parseInt(total, 10) || 0;
  const completedProjects = parseInt(completed, 10) || 0;
  const wipProjects = parseInt(wip, 10) || 0;
  const overdueProjects = parseInt(overdue, 10) || 0;

  return normalizePmjvkStatusCountsForFilter(
    {
      totalProjects,
      completedProjects,
      wipProjects,
      notStartedProjects: derivePmjvkNotStartedCount(
        totalProjects,
        completedProjects,
        wipProjects
      ),
      overdueProjects,
    },
    statusFilter
  );
};

const reducePmjvkAggregatedStatusOverall = (rows = [], statusFilter) => {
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

  return normalizePmjvkStatusCountsForFilter(
    {
      ...totals,
      notStartedProjects: derivePmjvkNotStartedCount(
        totals.totalProjects,
        totals.completedProjects,
        totals.wipProjects
      ),
    },
    statusFilter
  );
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
  if (!hasFilterValue(isMsdp)) return null;
  const val = String(isMsdp).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  if (val === "all") return "all";
  return null;
};
const parseIsNigrani = (isNigrani) => {
  if (!hasFilterValue(isNigrani)) return null;
  const val = String(isNigrani).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  return null;
};

const shouldApplyPmjvkTemporaryBackendFilters = (filters = {}) =>
  parseIsMsdp(filters.isMsdp) === true;

const parseGreaterThan150Cr = (greaterThan150Cr) =>
  String(greaterThan150Cr) === "true";

const parseAmountFilter = (amount) => {
  if (!hasFilterValue(amount)) return null;
  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
    const error = new Error("Invalid amount filter. Please provide a non-negative number.");
    error.statusCode = 400;
    throw error;
  }
  return parsedAmount;
};

const resolveMinProjectCostLakhsFilter = (filters = {}) => {
  if (hasFilterValue(filters.amountInLakhs)) {
    return parseAmountFilter(filters.amountInLakhs);
  }
  return parseAmountFilter(filters.amount);
};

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
  const startYearCompare = isMsdp === true ? "<= 2017" : "> 2017";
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

// const PMJVK_APPROVED_REF_STATUS_ID = 1;
const getPmjvkApprovedRefStatusId = async () => {
  const refStatus = await db.refStatuses.findOne({
    where: { name: "APPROVED" },
    attributes: ["Id"],
  });
  return refStatus?.Id;
}
const PMJVK_MIN_UNIT_COST_LAKHS = 20;
const PMJVK_GREATER_THAN_150_CR_COST = 15000; // lakhs (150 crore)



const getPmjvkApprovedProjectCondition = async (alias = "p") =>
  `${alias}."refStatusId" = ${await getPmjvkApprovedRefStatusId()}`;

const getPmjvkMsdpUcCertificateJoinSql = (
  projectAlias = "p",
  { joinType = "INNER" } = {}
) => `
  ${joinType} JOIN (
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

const getPmjvkUcFinancialSelectSql = (whenConditions = [], projectAlias = "p") => {
  const totalProjectCost = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."totalProjectCost", 0)::numeric`,
    whenConditions
  );
  const centralSupport = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."centralSupport", 0)::numeric`,
    whenConditions
  );
  const stateSupport = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."stateSupport", 0)::numeric`,
    whenConditions
  );
  const centralUc = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."totalCentralUcReceived", 0)::numeric`,
    whenConditions
  );
  const stateUc = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."totalStateUcReceived", 0)::numeric`,
    whenConditions
  );
  const centralSubmitted = getPmjvkProjectFinancialDedupExpr(`(
    SELECT COALESCE(SUM(total_uc_submitted), 0) / 100000.0
    FROM msdp_submited_uc_certificate_post_sna
    WHERE is_deleted = 0 AND project_id = ${projectAlias}."Id"
  )`, whenConditions);

  return `
  COALESCE(SUM(${totalProjectCost}), 0) AS "totalProjectCost",
  ${getPmjvkUnitFinancialSelectSql(whenConditions)},
  COALESCE(SUM(${centralSupport}), 0) AS "totalCentralSupport",
  COALESCE(SUM(${stateSupport}), 0) AS "totalStateSupport",
  COALESCE(SUM(${centralUc}), 0) AS "total_central_uc_received",
  COALESCE(SUM(${stateUc}), 0) AS "total_state_uc_received",
  (COALESCE(SUM(${centralSupport}), 0) - COALESCE(SUM(${centralUc}), 0)) AS "total_central_uc_pending",
  (COALESCE(SUM(${stateSupport}), 0) - COALESCE(SUM(${stateUc}), 0)) AS "total_state_uc_pending",
  COALESCE(SUM(${centralSubmitted}), 0) AS "total_central_uc_submitted",
  0 AS "total_state_uc_submitted",
  (COALESCE(SUM(${centralSupport}), 0) - COALESCE(SUM(${centralSubmitted}), 0)) AS "total_central_uc_yet_to_submit",
  COALESCE(SUM(${stateSupport}), 0) AS "total_state_uc_yet_to_submit",
  CASE
    WHEN COALESCE(SUM(${centralSupport}), 0) > 0
    THEN (COALESCE(SUM(${centralUc}), 0) / COALESCE(SUM(${centralSupport}), 0)) * 100
    ELSE 0
  END AS "central_share_utilization_percentage",
  CASE
    WHEN COALESCE(SUM(${stateSupport}), 0) > 0
    THEN (COALESCE(SUM(${stateUc}), 0) / COALESCE(SUM(${stateSupport}), 0)) * 100
    ELSE 0
  END AS "state_share_utilization_percentage"
`;
};

const mapPmjvkUcFinancialFields = (row = {}) => ({
  totalProjectCost: Number(row.totalProjectCost || 0),
  totalProjectCostForUnits: Number(row.totalProjectCostForUnits || 0),
  totalInfraProjectCostSumForUnits: Number(
    row.totalInfraProjectCostSumForUnits || 0
  ),
  totalNonInfraProjectCostSumForUnits: Number(
    row.totalNonInfraProjectCostSumForUnits || 0
  ),
  totalCentralSupport: Number(row.totalCentralSupport || 0),
  totalCentralSupportForUnits: Number(row.totalCentralSupportForUnits || 0),
  totalStateSupport: Number(row.totalStateSupport || 0),
  totalStateSupportForUnits: Number(row.totalStateSupportForUnits || 0),
  total_central_uc_received: Number(row.total_central_uc_received || 0),
  total_state_uc_received: Number(row.total_state_uc_received || 0),
  total_central_uc_pending: Number(row.total_central_uc_pending || 0),
  total_state_uc_pending: Number(row.total_state_uc_pending || 0),
  total_central_uc_submitted: Number(row.total_central_uc_submitted || 0),
  total_state_uc_submitted: Number(row.total_state_uc_submitted || 0),
  total_central_uc_yet_to_submit: Number(row.total_central_uc_yet_to_submit || 0),
  total_state_uc_yet_to_submit: Number(row.total_state_uc_yet_to_submit || 0),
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
      totalProjectCost: acc.totalProjectCost + row.totalProjectCost,
      totalProjectCostForUnits:
        acc.totalProjectCostForUnits + row.totalProjectCostForUnits,
      totalInfraProjectCostSumForUnits:
        acc.totalInfraProjectCostSumForUnits +
        row.totalInfraProjectCostSumForUnits,
      totalNonInfraProjectCostSumForUnits:
        acc.totalNonInfraProjectCostSumForUnits +
        row.totalNonInfraProjectCostSumForUnits,
      totalCentralSupport: acc.totalCentralSupport + row.totalCentralSupport,
      totalCentralSupportForUnits:
        acc.totalCentralSupportForUnits + row.totalCentralSupportForUnits,
      totalStateSupport: acc.totalStateSupport + row.totalStateSupport,
      totalStateSupportForUnits:
        acc.totalStateSupportForUnits + row.totalStateSupportForUnits,
      total_central_uc_received:
        acc.total_central_uc_received + row.total_central_uc_received,
      total_state_uc_received:
        acc.total_state_uc_received + row.total_state_uc_received,
    }),
    {
      totalProjectCost: 0,
      totalProjectCostForUnits: 0,
      totalInfraProjectCostSumForUnits: 0,
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0,
      totalCentralSupportForUnits: 0,
      totalStateSupport: 0,
      totalStateSupportForUnits: 0,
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
    id: "excludePqProjectTypes",
    applyOn: "pqProjectType",
    condition: (alias) => getPmjvkExcludedPqProjectTypeNamesCondition(alias),
  },
  {
    id: "excludeCybergram",
    condition: (alias) =>
      `NOT (COALESCE(${alias}."refSubItemsName", '') = 'Cybergram')`,
  },
  {
    id: "excludeUnitsWithCostLessThan20Lakh",
    applyOn: "unit",
    condition: (alias) =>
      `COALESCE(${alias}."unitCost", 0) >= ${PMJVK_MIN_UNIT_COST_LAKHS}`,
  },
];

const getPmjvkTemporaryBackendFiltersSql = (
  projectAlias = "p",
  unitAlias = PMJVK_UNIT_ALIAS,
  { excludePqProjectTypeFilter = false } = {}
) =>
  PMJVK_TEMPORARY_BACKEND_FILTERS.filter(
    (filter) =>
      !(excludePqProjectTypeFilter && filter.applyOn === "pqProjectType")
  )
    .map((filter) => {
      const alias =
        filter.applyOn === "unit"
          ? unitAlias
          : filter.applyOn === "pqProjectType"
            ? PMJVK_PQ_PROJECT_TYPE_ALIAS
            : projectAlias;
      return filter.condition(alias);
    })
    .join(" AND ");

const appendPmjvkTemporaryBackendFilters = (
  whereConditions,
  projectAlias = "p",
  unitAlias = PMJVK_UNIT_ALIAS,
  options = {}
) => {
  const temporaryFiltersSql = getPmjvkTemporaryBackendFiltersSql(
    projectAlias,
    unitAlias,
    options
  );
  if (temporaryFiltersSql) {
    whereConditions.push(temporaryFiltersSql);
  }
};

const appendPmjvkProjectFilters = async (
  whereConditions,
  replacements,
  filters = {},
  projectAlias = "p",
  { excludePqProjectTypeFilter = false } = {}
) => {
  const { year } = filters;
  const isMsdp = parseIsMsdp(filters.isMsdp);

  if (shouldApplyPmjvkTemporaryBackendFilters(filters)) {
    appendPmjvkTemporaryBackendFilters(
      whereConditions,
      projectAlias,
      PMJVK_UNIT_ALIAS,
      { excludePqProjectTypeFilter }
    );
  }
  whereConditions.push(await getPmjvkApprovedProjectCondition(projectAlias));
  if (isMsdp !== null && isMsdp !== "all") {
    whereConditions.push(getMsdpCondition(isMsdp, projectAlias));
  }
  appendPmjvkYearFilter(whereConditions, replacements, year, projectAlias);
};

const buildPmjvkProjectJoinFilter = async (filters = {}, projectAlias = "p") => {
  const conditions = [];
  const replacements = {};
  await appendPmjvkProjectFilters(conditions, replacements, filters, projectAlias);
  return {
    joinSql: conditions.join(" AND "),
    replacements,
  };
};

const buildPmjvkAggregatedGeoProjectJoinFilter = async (filters = {}, projectAlias = "p") =>
  await buildPmjvkProjectJoinFilter(filters, projectAlias);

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

const buildPmjvkDashboardCaseMatchGroups = (
  filters = {},
  resolvedSpecialStatus = null
) => {
  const statusMatch = isPmjvkActiveStatusFilter(filters.status)
    ? getPmjvkStatusFilterCondition(filters.status)
    : null;

  let specialMatch = null;
  if (resolvedSpecialStatus?.type === "greaterThan150Cr") {
    specialMatch = `COALESCE(pfd."totalProjectCost", 0) > ${PMJVK_GREATER_THAN_150_CR_COST}`;
  } else if (resolvedSpecialStatus?.type === "majorInitiative") {
    specialMatch = `:majorInitiativeTypeId = ANY(p."majorInitiativeTypeIds")`;
  } else if (parseGreaterThan150Cr(filters.greaterThan150Cr)) {
    specialMatch = `COALESCE(pfd."totalProjectCost", 0) > ${PMJVK_GREATER_THAN_150_CR_COST}`;
  }

  return {
    summaryMatches: [statusMatch, specialMatch].filter(Boolean),
    statusCountsMatches: [specialMatch].filter(Boolean),
    specialStatusMatches: [statusMatch].filter(Boolean),
  };
};

const collectPmjvkDashboardConditions = async (
  filters = {},
  {
    excludeStatusFilter = false,
    excludeSpecialStatusFilter = false,
    includeMsdpUcCertificateJoin = false,
    includeUnitGeoJoins = true,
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

  const whereConditions = [getPmjvkNotDeletedUnitCondition()];
  const replacements = {};

  let filterJoins = includeUnitGeoJoins
    ? getPmjvkBaseUnitJoinsSql()
    : getPmjvkCoreUnitJoinsSql();

  if (aspirationalBlock === "true") {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM blocks b_asp
      WHERE b_asp."Id" = pud."blockId"
        AND b_asp."isAspirationalBlock" = true
    )`);
  }

  if (includeMsdpUcCertificateJoin) {
    filterJoins += getPmjvkMsdpUcCertificateJoinSql("p");
  }

  if (hasFilterValue(stateId)) {
    whereConditions.push(`pud."stateId" IN (
      SELECT "Id" FROM states WHERE "stateCode" = (
        SELECT "stateCode" FROM states WHERE "Id" = :stateId
      )
    )`);
    replacements.stateId = stateId;
  }

  if (hasFilterValue(districtId)) {
    whereConditions.push(`pud."districtId" = :districtId`);
    replacements.districtId = districtId;
  }

  await appendPmjvkProjectFilters(whereConditions, replacements, filters, "p", {
    excludePqProjectTypeFilter:
      forGeoJoin && shouldApplyPmjvkTemporaryBackendFilters(filters),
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

const parsePmjvkGeoFromRow = (rawGeo) => {
  if (!rawGeo) return null;

  const geo =
    typeof rawGeo === "string" ? JSON.parse(rawGeo) : rawGeo;

  return geo?.Id ? geo : null;
};

const mapPmjvkUnitListItem = (row) => ({
  Id: row.Id,
  unitId: row.unitId || row.unitCode || null,
  titleOrProjectName: row.titleOrProjectName,
  lat: row.lat != null ? Number(row.lat) : null,
  lng: row.lng != null ? Number(row.lng) : null,
  pincode: row.pincode != null ? Number(row.pincode) : null,
  block: parsePmjvkGeoFromRow(row.block),
  district: parsePmjvkGeoFromRow(row.district),
  state: parsePmjvkGeoFromRow(row.state),
  unitBlockName: row.unitBlockName ?? null,
  unitDistrictName: row.unitDistrictName ?? null,
  unitStateName: row.unitStateName ?? null,
  isGeoTagged: Boolean(row.isGeoTagged),
  departmentName:
    row.departmentName ||
    row.proposingDeptName ||
    row.organization ||
    row.nameOfTheExecutingDepartment ||
    null,
  address: row.address || row.completeAddress || null,
  projectDurationMonths:
    row.projectDurationMonths != null
      ? Number(row.projectDurationMonths)
      : (row.projectDuration != null && !isNaN(parseInt(row.projectDuration, 10))
        ? parseInt(row.projectDuration, 10)
        : null),
  attachments: parseAttachmentsFromRow(row.attachments),
  project: {
    projectId: row.projectId,
    projectName: row.projectName || row.titleOrProjectName || null,
    projectBlockName: row.projectBlockName || row.unitBlockName || null,
    projectDistrictName: row.projectDistrictName,
    projectStateName: row.projectStateName,
    totalProjectCost: Number(row.totalProjectCost || 0),
  },
});

const getPmjvkProjectFinancialJoinSql = (financialJoin) =>
  financialJoin ||
  `LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"`;

const mapPmjvkStatusCountsRow = (row = {}, statusFilter) => {
  const counts = mapPmjvkAggregatedStatusCounts(
    {
      total: row.totalProjects,
      completed: row.completed,
      wip: row.wip,
      overdue: row.overdue,
    },
    statusFilter
  );

  return {
    totalProjects: counts.totalProjects,
    totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    Completed: counts.completedProjects,
    WIP: counts.wipProjects,
    "Not Started": counts.notStartedProjects,
    Overdue: counts.overdueProjects,
  };
};

const getPmjvkCompletedUnitsSumSql = (
  unitAlias = PMJVK_UNIT_ALIAS,
  { requireProjectMatch = false, statusFilter } = {}
) => {
  if (isPmjvkActiveStatusFilter(statusFilter) && statusFilter !== "Completed") {
    return "0";
  }

  const completed = getPmjvkCompletedCondition(unitAlias);
  const unitsCompleted = getPmjvkUnitsCompletedExpr(unitAlias);
  const projectMatch = requireProjectMatch ? `p."Id" IS NOT NULL AND ` : "";
  return `SUM(CASE WHEN ${projectMatch}${completed} THEN ${unitsCompleted} ELSE 0 END)`;
};

const mapPmjvkSpecialStatusCountsRow = (row = {}) => ({
  totalProjects: parseInt(row.totalProjects || 0, 10),
  totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
  totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
  BDP: parseInt(row.bdp || 0, 10),
  "100 Days": parseInt(row.hundredDays || 0, 10),
  "PMO Monitored": parseInt(row.pmoMonitored || 0, 10),
  "Greater than 150cr": parseInt(row.greaterThan150Cr || 0, 10),
});

const mapPmjvkSectorWiseProgress = (sectorResults, allProjectsCount) =>
  (sectorResults || []).map((s) => {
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
      allProjectsCount > 0 ? (totalProjects / allProjectsCount) * 100 : 0;

    return {
      sectorId: s.sectorId,
      sectorName: s.sectorName,
      totalProjects,
      totalGeoTaggedUnits: Number(s.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(s.totalNonGeoTaggedUnits || 0),
      totalProjectsPercentage,
      centralSupportSum,
      totalUnitsCompleted,
      totalEffectiveUnits,
      financialProgressPercent,
      physicalProgressPercent,
      totalProjectCost: Number(s.totalProjectCost || 0),
      totalProjectCostForUnits: Number(s.totalProjectCostForUnits || 0),
      totalInfraProjectCostSumForUnits: Number(
        s.totalInfraProjectCostSumForUnits || 0
      ),
      totalNonInfraProjectCostSumForUnits: Number(
        s.totalNonInfraProjectCostSumForUnits || 0
      ),
      totalCentralSupport: Number(s.totalCentralSupport || centralSupportSum || 0),
      totalCentralSupportForUnits: Number(s.totalCentralSupportForUnits || 0),
      totalStateSupport: Number(s.totalStateSupport || 0),
      totalStateSupportForUnits: Number(s.totalStateSupportForUnits || 0),
    };
  });

const buildLegacyRawFilters = async (filters = {}) => {
  const { stateId, districtId, year, yearUpTo, yearFrom } = filters;
  const whereConditions = ["ucl.ref_status_id = 1", "ucl.is_deleted = 0"];
  const replacements = {};

  if (stateId) {
    const s = await db.states.findByPk(stateId);
    if (s) {
      whereConditions.push("ucl.state_code = :stateCode");
      replacements.stateCode = s.stateCode.trim();
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (districtId) {
    const d = await db.districts.findByPk(districtId);
    if (d) {
      whereConditions.push("ucl.disct_code = :districtCode");
      replacements.districtCode = d.distCode;
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year }
        ]
      }
    });
    if (fy) {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = fy.value;
    } else {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = year;
    }
  } else {
    if (yearUpTo) whereConditions.push(`ucl.year_approval <= '${yearUpTo}'`);
    if (yearFrom) whereConditions.push(`ucl.year_approval >= '${yearFrom}'`);
  }

  return { whereConditions, replacements };
};
const buildNigraniLegacyRawFilters = async (filters = {}) => {
  const { stateId, districtId, year } = filters;
  const whereConditions = ["ucl.ref_status_id = 1", "ucl.is_deleted = 0"];
  const replacements = {};

  if (stateId) {
    const s = await db.states.findByPk(stateId);
    if (s) {
      whereConditions.push("ucl.state_code = :stateCode");
      replacements.stateCode = s.stateCode.trim();
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (districtId) {
    const d = await db.districts.findByPk(districtId);
    if (d) {
      whereConditions.push("ucl.disct_code = :districtCode");
      replacements.districtCode = d.distCode;
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year }
        ]
      }
    });
    if (fy) {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = fy.value;
    } else {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = year;
    }
  }

  return { whereConditions, replacements };
};

const getLegacyStatusCondition = (status) => {
  if (!status || status === "All") return "";
 if (status === "Completed") {
  return "";
}
  if (status === "WIP") {
  return " AND project_physical_status = 'Not Complete' AND work_in_progress_units > 0 ";
}
  if (status === "Not Started") {
    return " AND project_physical_status = 'Not Complete' AND units_completed = 0 AND work_in_progress_units = 0 AND units_not_started > 0 "; // ← added units_not_started > 0
  }
  if (status === "TBD") { // ← new case
    return " AND project_physical_status = 'Not Complete' AND units_completed = 0 AND work_in_progress_units = 0 AND units_to_be_dropped_active > 0 ";
  }
  if (status === "Overdue") {
    return " AND FALSE ";
  }
  return "";
};

const getNIgraniLegacyStatusCondition = (status) => {
  if (!status || status === "All") return "";
  if (status === "Completed") {
    return " AND project_physical_status = 'Complete' ";
  }
  if (status === "WIP") {
    return " AND project_physical_status = 'Not Complete' AND work_in_progress_units > 0 ";
  }
  if (status === "Not Started") {
    return " AND project_physical_status = 'Not Complete' AND units_completed = 0 AND work_in_progress_units = 0 ";
  }
  if (status === "Overdue") {
    return " AND FALSE ";
  }
  return "";
};

const buildLegacyCteSql = (whereClause) => {
  return `
    WITH ucl_agg AS (
      SELECT
        ucl.id AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(ucl.block_town_name) AS block_name,
        MIN(ucl.year_approval) AS year_approval,
        MIN(so.sector_name) AS sector_name,
        COALESCE(MIN(ucl.state_name), MIN(s.name)) AS state_name,
        MIN(ucl.district_name) AS disc_name,
        MIN(ucl.msdp_items_name) AS project_type,
        MIN(ucl.ec_number) AS ec_number,
        MIN(ucl.sharing_ratio) AS sharing_ratio,
        MIN(ppt.name) AS pq_project_type,
        MAX(ucl.type) AS ucl_type,
        SUM(ucl.units_number) AS number_of_units,
        SUM(ucl.total_cost) AS total_cost,
        SUM(ucl.central_share) AS central_share,
        SUM(ucl.state_share) AS state_share,
        ucl.ec_meeting_first_date AS ec_meeting_date,
        ucl.as_date AS as_date,
        MIN(p."stateId") AS state_id,
        MIN(p."districtId") AS district_id
      FROM pmjvk_uc_legacy ucl
      LEFT JOIN sectors_old so ON so.id = ucl.msdp_sector_id
      LEFT JOIN projects p ON p."legacyId" = ucl.id
      LEFT JOIN states s ON s."Id" = p."stateId"
      LEFT JOIN "pqProjectTypes" ppt ON ppt."Id" = p."pqProjectTypeId"
      ${whereClause}
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code
    ),
    fo_agg AS (
      SELECT
          distinct up."projectId" as project_unit_detail_id
      FROM "userProjects" up
      JOIN users u ON u."Id" = up."userId"
      JOIN roles r ON r."Id" = u."roleId"
      WHERE r."name" = 'Field Officer'
      and up."isActive" = true
    ),
    cert_agg AS (
      SELECT
        p."legacyId" AS legacy_id,
        COALESCE(pfd."totalCentralUcReceived", 0) AS total_uc_received,
        COALESCE(pfd."totalStateUcReceived", 0) AS total_uc_received_state,
        COALESCE(pfd.total_central_expenditure, 0) AS total_central_expenditure
      FROM "projectFinancialDetails" pfd
      INNER JOIN projects p ON p."Id" = pfd."projectId"
      WHERE p."legacyId" IS NOT NULL
    ),
    submitted_agg AS (
      SELECT
        pmjvk_uc_legacy_id AS legacy_id,
        COALESCE(SUM(total_uc_submitted), 0) / 100000.0 AS total_uc_submitted
      FROM msdp_submited_uc_certificate_post_sna
      WHERE is_deleted = 0
      GROUP BY pmjvk_uc_legacy_id
    ),
    pud_agg AS (
      SELECT
        leg.project_id,
        leg.disct_code,
        MAX(pud."titleOrProjectName") AS project_name,
        MAX(pud.organization) AS pud_organization,
        COALESCE(SUM(pud."noOfUnitsCompleted"), 0)
          + COALESCE(SUM(pud."noOfUnitsCompletedNotFunctional"), 0)
          + COALESCE(SUM(pud."noOfUnitsFunctional"), 0) AS units_completed,
        SUM(CASE WHEN COALESCE(pud."droppedUnit", 0) = 0 THEN COALESCE(pud."noOfUnitsWorkInProgress", 0) ELSE 0 END) AS work_in_progress_units,
        SUM(pud."noOfUnitsTobedropped") AS units_to_be_dropped,
        SUM(pud."centralRel1" + pud."centralRel2" + pud."centralRel3") AS total_central_release,
        SUM(pud."stateRel1" + pud."stateRel2" + pud."stateRel3") AS total_state_release,
        SUM(CASE WHEN COALESCE(pud."droppedUnit", 0) = 0 THEN COALESCE(pud."noOfUnitsNotStarted", 0) ELSE 0 END) AS units_not_started,
        SUM(CASE WHEN COALESCE(pud."droppedUnit", 0) = 0 THEN COALESCE(pud."noOfUnitsTobedropped", 0) ELSE 0 END) AS units_to_be_dropped_active,
        SUM(pud."droppedUnit") AS unit_dropped,
        SUM(CASE WHEN pud.lat IS NOT NULL AND pud.lng IS NOT NULL AND COALESCE(pud."droppedUnit", 0) = 0 THEN 1 ELSE 0 END) AS geotagged,
        SUM(CASE WHEN (pud.lat IS NULL OR pud.lng IS NULL) AND COALESCE(pud."droppedUnit", 0) = 0 THEN 1 ELSE 0 END) AS non_geotagged,
        SUM(
          CASE
              WHEN fo.project_unit_detail_id IS NOT NULL
              THEN 1
              ELSE 0
          END
      ) AS field_officer_assigned
      FROM "projectUnitDetails" pud
      LEFT JOIN "fo_agg" fo on fo.project_unit_detail_id = pud."Id"
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = pud."pmjvkUcLegacyId"
      WHERE COALESCE(pud."isDeleted", 0) = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
      GROUP BY leg.project_id, leg.disct_code
    ),
    final AS (
      SELECT
        ua.legacy_id,
        ua.project_id,
        ua.state_id,
        ua.district_id,
        CASE
          WHEN ua.ucl_type = 'central' THEN pa.pud_organization
          ELSE ua.state_name
        END AS state_name,
        ua.disc_name,
        ua.block_name,
        ua.ec_number,
        ua.sharing_ratio,
        ua.year_approval,
        ua.ec_meeting_date,
        ua.as_date,
        pa.project_name,
        ua.sector_name,
        ua.pq_project_type,
        ua.project_type,
        ua.total_cost,
        ua.central_share,
        ua.state_share,
        COALESCE(pa.total_central_release, 0) AS total_central_release,
        COALESCE(pa.total_state_release, 0) AS total_state_release,
        ua.number_of_units,
        COALESCE(pa.units_completed, 0) AS units_completed,
        COALESCE(pa.unit_dropped, 0) AS unit_dropped,
        COALESCE(pa.work_in_progress_units, 0) AS work_in_progress_units,
        COALESCE(pa.units_to_be_dropped, 0) AS units_to_be_dropped,
        COALESCE(pa.units_to_be_dropped_active, 0) AS units_to_be_dropped_active,
        COALESCE(pa.units_not_started, 0) AS units_not_started,
        COALESCE(pa.geotagged, 0) AS geotagged,
        COALESCE(pa.non_geotagged, 0) AS non_geotagged,
        COALESCE(pa.field_officer_assigned, 0) AS field_officer_assigned,
        COALESCE(ca.total_uc_received,0) AS total_uc_received,
        COALESCE(ca.total_uc_received_state,0) AS total_uc_received_state,
        COALESCE(ca.total_central_expenditure,0) AS total_central_expenditure,
        COALESCE(sub.total_uc_submitted, 0) AS total_uc_submitted,
        CASE
          WHEN ua.number_of_units = COALESCE(pa.units_completed,0) + COALESCE(pa.unit_dropped,0)
          THEN 'Complete'
          ELSE 'Not Complete'
        END AS project_physical_status
      FROM ucl_agg ua
      LEFT JOIN pud_agg pa ON ua.project_id = pa.project_id AND ua.disct_code = pa.disct_code
      LEFT JOIN cert_agg ca ON ua.legacy_id = ca.legacy_id
      LEFT JOIN submitted_agg sub ON ua.legacy_id = sub.legacy_id
    )
  `;
};

const buildNigraniLegacyCteSql = (whereClause) => {
  return `
    WITH 
    ucl_agg AS (
      SELECT
        ucl.id AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(ucl.block_town_name) AS block_name,
        MIN(ucl.year_approval) AS year_approval,
        MIN(so.sector_name) AS sector_name,
        MIN(ucl.state_name) AS state_name,
        MIN(ucl.district_name) AS disc_name,
        MIN(ucl.msdp_items_name) AS project_type,
        MIN(ucl.ec_number) AS ec_number,
        MIN(ucl.sharing_ratio) AS sharing_ratio,
        MIN(ppt.name) AS pq_project_type,
        MAX(ucl.type) AS ucl_type,
        SUM(ucl.units_number) AS number_of_units,
        SUM(ucl.total_cost) AS total_cost,
        SUM(ucl.central_share) AS central_share,
        SUM(ucl.state_share) AS state_share,
        ucl.ec_meeting_first_date AS ec_meeting_date,
        ucl.as_date AS as_date,
        MIN(p."stateId") AS state_id,
        MIN(p."districtId") AS district_id,
        MIN(fy."startYear") as approval_fy_start_year
      FROM pmjvk_uc_legacy ucl
      LEFT JOIN sectors_old so ON so.id = ucl.msdp_sector_id
      LEFT JOIN projects p ON p."legacyId" = ucl.id
      LEFT JOIN "pqProjectTypes" ppt ON ppt."Id" = p."pqProjectTypeId"
      LEFT JOIN "financialYears" fy on fy."Id" = p."yearApproval"
      ${whereClause}
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code, ucl.ec_meeting_first_date, ucl.as_date
    ),
    fo_agg AS (
      SELECT
          distinct up."projectId" as project_unit_detail_id
      FROM "userProjects" up
      JOIN users u ON u."Id" = up."userId"
      JOIN roles r ON r."Id" = u."roleId"
      WHERE r."name" = 'Field Officer'
      and up."isActive" = true
    ),
    cert_agg AS (
      SELECT
        leg.project_id,
        SUM(COALESCE(cert.total_uc_received,0)) AS total_uc_received,
        SUM(COALESCE(cert.total_uc_received_state,0)) AS total_uc_received_state,
        SUM(COALESCE(cert.total_expenditure,0)) AS total_central_expenditure
      FROM msdp_uc_certificate cert
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = cert.pmjvk_uc_legacy_id
      WHERE cert.is_deleted = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
      GROUP BY leg.project_id
    ),
    pud_agg AS (
      SELECT
        leg.project_id,
        leg.disct_code,
        COUNT(*) AS total_nigrani_units,
        SUM(CASE WHEN (COALESCE(pud."noOfUnitsCompleted",0)) > 0 THEN 1 ELSE 0 END) AS completed_nigrani_units,
SUM(CASE WHEN COALESCE(pud."noOfUnitsWorkInProgress",0) > 0 THEN 1 ELSE 0 END) AS wip_nigrani_units,
SUM(CASE WHEN COALESCE(pud."noOfUnitsNotStarted",0) > 0 THEN 1 ELSE 0 END) AS not_started_nigrani_units,
        MAX(pud."titleOrProjectName") AS project_name,
        MAX(pud.organization) AS pud_organization,
        MIN(pud."unitCost") as unit_cost,
        COALESCE(SUM(pud."noOfUnitsCompleted"),0)
          + COALESCE(SUM(pud."noOfUnitsCompletedNotFunctional"),0)
          + COALESCE(SUM(pud."noOfUnitsFunctional"),0) AS units_completed,
        SUM(pud."noOfUnitsWorkInProgress") AS work_in_progress_units,
        SUM(pud."noOfUnitsTobedropped") AS units_to_be_dropped,
        SUM(pud."centralRel1" + pud."centralRel2" + pud."centralRel3") AS total_central_release,
        SUM(pud."stateRel1" + pud."stateRel2" + pud."stateRel3") AS total_state_release,
        SUM(pud."noOfUnitsNotStarted") AS units_not_started,
        SUM(pud."droppedUnit") AS unit_dropped,
      SUM(CASE WHEN (pud."lat" is not null and pud."lng" is not null) THEN 1 ELSE 0 END) AS geotagged,
      SUM(CASE WHEN (pud."lat" is null or pud."lng" is null) THEN 1 ELSE 0 END) AS non_geotagged,
      SUM(
          CASE
              WHEN fo.project_unit_detail_id IS NOT NULL
              THEN 1
              ELSE 0
          END
      ) AS field_officer_assigned,
MIN(leg.total_cost) AS total_cost,          
    MIN(leg.central_share) AS central_share,   
    MIN(leg.state_share) AS state_share
      FROM "projectUnitDetails" pud
      LEFT JOIN "fo_agg" fo on fo.project_unit_detail_id = pud."Id"
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = pud."pmjvkUcLegacyId"
      WHERE COALESCE(pud."isDeleted", 0) = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
        AND coalesce(pud."droppedUnit", 0) = 0
      GROUP BY leg.project_id, leg.disct_code
    ),
    final AS (
      SELECT
        ua.legacy_id,
        ua.project_id,
        ua.state_id,
        ua.district_id,
        pa.unit_cost,
        CASE
          WHEN ua.ucl_type = 'central' THEN pa.pud_organization
          ELSE ua.state_name
        END AS state_name,
        ua.disc_name,
        ua.block_name,
        ua.ec_number,
        ua.sharing_ratio,
        ua.year_approval,
        ua.ec_meeting_date,
        ua.as_date,
        pa.project_name,
        ua.sector_name,
        ua.pq_project_type,
        ua.project_type,
        ua.approval_fy_start_year,
        COALESCE(pa.total_cost, 0) AS total_cost,
COALESCE(pa.central_share, 0) AS central_share,
COALESCE(pa.state_share, 0) AS state_share,
        COALESCE(pa.completed_nigrani_units, 0) AS completed_nigrani_units,
COALESCE(pa.wip_nigrani_units, 0) AS wip_nigrani_units,
COALESCE(pa.not_started_nigrani_units, 0) AS not_started_nigrani_units,
        COALESCE(pa.total_nigrani_units, 0) AS total_nigrani_units,
        COALESCE(pa.total_central_release, 0) AS total_central_release,
        COALESCE(pa.total_state_release, 0) AS total_state_release,
        ua.number_of_units,
        COALESCE(pa.units_completed, 0) AS units_completed,
        COALESCE(pa.unit_dropped, 0) AS unit_dropped,
        COALESCE(pa.work_in_progress_units, 0) AS work_in_progress_units,
        COALESCE(pa.units_to_be_dropped, 0) AS units_to_be_dropped,
        COALESCE(pa.units_not_started, 0) AS units_not_started,
        COALESCE(pa.geotagged, 0) AS geotagged,
        COALESCE(pa.non_geotagged, 0) AS non_geotagged,
        COALESCE(pa.field_officer_assigned, 0) AS field_officer_assigned,
        COALESCE(ca.total_uc_received,0) / 10000000.0 AS total_uc_received,
        COALESCE(ca.total_uc_received_state,0) / 10000000.0 AS total_uc_received_state,
        COALESCE(ca.total_central_expenditure,0) AS total_central_expenditure,
        CASE
          WHEN ua.number_of_units = COALESCE(pa.units_completed,0) + COALESCE(pa.unit_dropped,0)
          THEN 'Complete'
          ELSE 'Not Complete'
        END AS project_physical_status
      FROM ucl_agg ua
      INNER  JOIN pud_agg pa ON ua.project_id = pa.project_id AND ua.disct_code = pa.disct_code
      LEFT JOIN cert_agg ca ON ua.project_id = ca.project_id
      WHERE 1=1
      AND (
            ( 
              approval_fy_start_year > 2017 and
              pq_project_type not in 
              ('Non Civil works- Bicycle/ furniture/ Equipment/ Training')
            )
            or (
              approval_fy_start_year <= 2017 and
              pq_project_type not in (
                'IAY', 'AWC', 'HandPump', 'Drinking Water', 'Sanitation Projects',
                'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
                'SMART Classroom/ Computer Lab/ Teaching Aid in school'
              )
              and unit_cost > 20
            )
          )
      )
  `;
};

const runLegacyQuery = async (query, replacements) => {
  return db.sequelize.transaction(async (t) => {
    await db.sequelize.query("SET LOCAL work_mem = '64MB'", { transaction: t });
    const rows = await db.sequelize.query(query, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
      transaction: t,
    });
    return rows;
  });
};

const getLegacyCteSqlAndReplacements = async (filters = {}) => {
  const { whereConditions, replacements } = await buildLegacyRawFilters(filters);
  const whereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  const statusFilterSql = getLegacyStatusCondition(filters.status);

  let stateNameFilterSql = "";
  if (filters.stateId) {
    const s = await db.states.findByPk(filters.stateId);
    if (s) {
      replacements.filterStateId = s.Id;
      
      const stateNames = [s.name.toLowerCase().trim()];
      if (s.Id === '8079f6757d8c447') { // Andaman old
        stateNames.push("andaman & nicobar");
        stateNames.push("andaman and nicobar");
      } else if (s.Id === '5eeded98f366485') { // Andaman new
        stateNames.push("andaman and nicobar islands");
        stateNames.push("andaman & nicobar islands");
      } else if (s.Id === '1151d62640264d7') { // Tamilnadu old — data has mixed spellings
        stateNames.push("tamilnadu");
        stateNames.push("tamil nadu");
      } else if (s.Id === '6e1368129c0f401') { // Tamil Nadu new
        stateNames.push("tamil nadu");
        stateNames.push("tamilnadu");
      } else if (s.Id === 'ede86b64dafc40a') { // J&K old
        stateNames.push("jammu & kashmir");
      } else if (s.Id === 'e8ad12c8a0044df') { // J&K new
        stateNames.push("jammu and kashmir");
      } else if (s.Id === '5871cfd38d464a6') { // UP
        stateNames.push("uttar pradesh");
        stateNames.push("uttarp.");
      }

      replacements.filterStateNames = stateNames;
      stateNameFilterSql = ` AND (state_name IS NULL OR LOWER(state_name) IN (:filterStateNames)) `;
    }
  }

  const cte = buildLegacyCteSql(whereClause);
  return { cte, replacements, statusFilterSql, stateNameFilterSql };
};

const getNigraniLegacyCteSqlAndReplacements = async (filters = {}) => {
  const { whereConditions, replacements } = await buildNigraniLegacyRawFilters(filters);
  const whereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  const statusFilterSql = getNIgraniLegacyStatusCondition(filters.status);

  let stateNameFilterSql = "";
  if (filters.stateId) {
    const s = await db.states.findByPk(filters.stateId);
    if (s) {
      replacements.filterStateId = s.Id;
      
      const stateNames = [s.name.toLowerCase().trim()];
      if (s.Id === '8079f6757d8c447') { // Andaman old
        stateNames.push("andaman & nicobar");
        stateNames.push("andaman and nicobar");
      } else if (s.Id === '5eeded98f366485') { // Andaman new
        stateNames.push("andaman and nicobar islands");
        stateNames.push("andaman & nicobar islands");
      } else if (s.Id === '1151d62640264d7') { // Tamilnadu old — data has mixed spellings
        stateNames.push("tamilnadu");
        stateNames.push("tamil nadu");
      } else if (s.Id === '6e1368129c0f401') { // Tamil Nadu new
        stateNames.push("tamil nadu");
        stateNames.push("tamilnadu");
      } else if (s.Id === 'ede86b64dafc40a') { // J&K old
        stateNames.push("jammu & kashmir");
      } else if (s.Id === 'e8ad12c8a0044df') { // J&K new
        stateNames.push("jammu and kashmir");
      } else if (s.Id === '5871cfd38d464a6') { // UP
        stateNames.push("uttar pradesh");
        stateNames.push("uttarp.");
      }

      replacements.filterStateNames = stateNames;
      stateNameFilterSql = ` AND (state_name IS NULL OR LOWER(state_name) IN (:filterStateNames)) `;
    }
  }

  const cte = buildNigraniLegacyCteSql(whereClause);
  return { cte, replacements, statusFilterSql, stateNameFilterSql };
};

const getPmjvkLegacyDashboard = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const [result] = await sequelize.query(`
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'refStatuses'
  ) AS exists;
`);


const hasRefStatuses = result[0].exists;

let approvedJoin = '';
let approvedCondition = '';

if (hasRefStatuses) {
  approvedJoin = `
    INNER JOIN "refStatuses" rs
      ON rs."Id" = p."refStatusId"
  `;

  approvedCondition = `
    AND UPPER(rs."name") = 'APPROVED'
  `;
} else {
  approvedCondition = `
    AND p."refStatusId" = ${await getPmjvkApprovedRefStatusId()}
  `;
}
 const statusUnitExpr = (() => {
  if (!filters.status || filters.status === 'All' || filters.status === 'Completed')
    return `number_of_units - unit_dropped`;
  if (filters.status === 'WIP') return `work_in_progress_units`;
  if (filters.status === 'Not Started') return `units_not_started`;
  if (filters.status === 'TBD') return `units_to_be_dropped_active`;
  return `number_of_units - unit_dropped`;
})();

const isFiltered = !!(filters.status && filters.status !== 'All');

const financialUnitExpr = (() => {
  if (!filters.status || filters.status === 'All') return `number_of_units - unit_dropped`;
  if (filters.status === 'Completed') return `
    GREATEST(0, 
      number_of_units - unit_dropped - work_in_progress_units - units_not_started - units_to_be_dropped_active
    )
  `;
  if (filters.status === 'WIP') return `work_in_progress_units`;
  if (filters.status === 'Not Started') return `units_not_started`;
  if (filters.status === 'TBD') return `units_to_be_dropped_active`;
  return `number_of_units - unit_dropped`;
})();

const financialExpr = (field) => isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 THEN ${field} * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(${field})`;


  const query = `
    ${cte}
    SELECT
      COUNT(*) AS "totalProjects",
      SUM(number_of_units) AS "totalUnits",
      SUM(${statusUnitExpr}) AS "totalStatusUnits",
      SUM(CASE WHEN (${statusUnitExpr}) > 0 THEN geotagged ELSE 0 END) AS "totalGeoTaggedUnits",
      SUM(CASE WHEN (${statusUnitExpr}) > 0 THEN non_geotagged ELSE 0 END) AS "totalNonGeoTaggedUnits",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN ${statusUnitExpr} ELSE 0 END) AS "infraUnits",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN ${statusUnitExpr} ELSE 0 END) AS "nonInfraUnits",
      ${financialExpr('total_cost')} AS "totalProjectCostSum",
${financialExpr('total_cost')} AS "totalProjectCost",
${financialExpr('total_cost')} AS "totalProjectCostForUnits",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 AND COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END)`
} AS "totalInfraProjectCostSum",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 AND pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END)`
} AS "totalNonInfraProjectCostSum",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 AND COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END)`
} AS "totalInfraProjectCostSumForUnits",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 AND pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END)`
} AS "totalNonInfraProjectCostSumForUnits",
${financialExpr('central_share')} AS "totalCentralSupport",
${financialExpr('central_share')} AS "totalCentralSupportForUnits",
${financialExpr('state_share')} AS "totalStateSupport",
${financialExpr('state_share')} AS "totalStateSupportForUnits",
${financialExpr('total_uc_received')} AS "total_central_uc_received",
${financialExpr('total_uc_received_state')} AS "total_state_uc_received",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 THEN (central_share - total_uc_received) * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(central_share - total_uc_received)`
} AS "total_central_uc_pending",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 THEN (state_share - total_uc_received_state) * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(state_share - total_uc_received_state)`
} AS "total_state_uc_pending",
${financialExpr('total_uc_submitted')} AS "total_central_uc_submitted",
0 AS "total_state_uc_submitted",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 THEN (central_share - total_uc_submitted) * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(central_share - total_uc_submitted)`
} AS "total_central_uc_yet_to_submit",
${isFiltered
  ? `SUM(CASE WHEN (${financialUnitExpr}) > 0 THEN state_share * (${financialUnitExpr})::numeric / NULLIF(number_of_units - unit_dropped, 0) ELSE 0 END)`
  : `SUM(state_share)`
} AS "total_state_uc_yet_to_submit",
${financialExpr('total_central_release')} AS "totalCentralShareReleased",
${financialExpr('total_state_release')} AS "totalStateShareReleased",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete' AND work_in_progress_units > 0
          THEN work_in_progress_units
          ELSE 0
        END
      ) AS "wip",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete'
            AND work_in_progress_units = 0
            AND units_completed = 0
            AND units_to_be_dropped_active = 0
            AND units_not_started > 0
          THEN units_not_started
          ELSE 0
        END
      ) AS "notStarted",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete'
            AND work_in_progress_units = 0
            AND units_completed = 0
            AND units_to_be_dropped_active > 0
          THEN units_to_be_dropped_active
          ELSE 0
        END
      ) AS "tbd"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
  `;

  // Build special status query (BDP / 100 Days / PMO Monitored / >150Cr) on projects table
  // majorInitiativeType is a comma-separated numeric string: BDP=2, PMO Monitored=3, 100 Days=4
  const specialReplacements = {};

  let specialYearJoin = "";
  let specialYearCond = "";
  if (filters.yearFrom || filters.yearUpTo) {
    specialYearJoin = `LEFT JOIN "financialYears" fy_sp ON fy_sp."Id" = p."yearApproval"`;
    if (filters.yearFrom) specialYearCond += ` AND fy_sp."value" >= '${filters.yearFrom}'`;
    if (filters.yearUpTo) specialYearCond += ` AND fy_sp."value" <= '${filters.yearUpTo}'`;
  }

  let specialStateCond = "";
  if (filters.stateId) {
    const stateForSpecial = await db.states.findByPk(filters.stateId);
    if (stateForSpecial && stateForSpecial.stateCode) {
      specialStateCond = ` AND p."stateId" IN (SELECT "Id" FROM states WHERE "stateCode" = :specialStateCode)`;
      specialReplacements.specialStateCode = stateForSpecial.stateCode.trim();
    } else {
      specialStateCond = ` AND FALSE`;
    }
  }

  const specialQuery = `
  SELECT
    SUM(CASE WHEN '2' = ANY(string_to_array(COALESCE(p."majorInitiativeType", ''), ',')) THEN 1 ELSE 0 END)::int AS bdp,
    SUM(CASE WHEN '4' = ANY(string_to_array(COALESCE(p."majorInitiativeType", ''), ',')) THEN 1 ELSE 0 END)::int AS "hundredDays",
    SUM(CASE WHEN '3' = ANY(string_to_array(COALESCE(p."majorInitiativeType", ''), ',')) THEN 1 ELSE 0 END)::int AS pmo,
    SUM(CASE WHEN EXISTS (
      SELECT 1
      FROM "projectFinancialDetails" pfd_sp
      WHERE pfd_sp."projectId" = p."Id"
        AND pfd_sp."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
    ) THEN 1 ELSE 0 END)::int AS "gt150cr"
  FROM projects p
  ${approvedJoin}
  ${specialYearJoin}
  WHERE 1=1
  ${approvedCondition}
  ${specialYearCond}
  ${specialStateCond}
`;
  const [rows, specialRows] = await Promise.all([
    runLegacyQuery(query, replacements),
    db.sequelize.query(specialQuery, {
      replacements: specialReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  const row = rows[0] || {};
  const specialRow = specialRows[0] || {};
const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
const totalProjects = Number(row.totalUnits || 0);
let totalUnits;

const wip = Number(row.wip || 0);
const notStarted = Number(row.notStarted || 0);
const tbd = Number(row.tbd || 0);
if (filters.status === 'Completed') {
  // derive completed the same way as no-filter case
  const allUnits = Number(row.totalStatusUnits || 0);
  totalUnits = Math.max(0, allUnits - wip - notStarted - tbd);
} else {
  totalUnits = Number(row.totalStatusUnits || 0);
}

const completed = filters.status === 'Completed'
  ? totalUnits
  : Math.max(0, totalUnits - wip - notStarted - tbd);

  const totalCentralSupport = Number(row.totalCentralSupport || 0);
  const totalStateSupport = Number(row.totalStateSupport || 0);
  const totalCentralUcReceived = Number(row.total_central_uc_received || 0);
  const totalStateUcReceived = Number(row.total_state_uc_received || 0);
  const totalCentralUcSubmitted = Number(row.total_central_uc_submitted || 0);
  const totalStateUcSubmitted = Number(row.total_state_uc_submitted || 0);
  const totalCentralUcYetToSubmit = Number(row.total_central_uc_yet_to_submit || 0);
  const totalStateUcYetToSubmit = Number(row.total_state_uc_yet_to_submit || 0);

  const central_share_utilization_percentage = totalCentralSupport > 0 ? (totalCentralUcReceived / totalCentralSupport) * 100 : 0;
  const state_share_utilization_percentage = totalStateSupport > 0 ? (totalStateUcReceived / totalStateSupport) * 100 : 0;

  return {
    totalProjects,
    totalUnits,
    totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    totalDroppedUnits: Number(row.totalDroppedUnits || 0),
    infraUnits: Number(row.infraUnits || 0),
    nonInfraUnits: Number(row.nonInfraUnits || 0),
    totalProjectCostSum: Number(row.totalProjectCostSum || 0),
    totalInfraProjectCostSum: Number(row.totalInfraProjectCostSum || 0),
    totalNonInfraProjectCostSum: Number(row.totalNonInfraProjectCostSum || 0),
    totalProjectCost: Number(row.totalProjectCost || 0),
    totalProjectCostForUnits: Number(row.totalProjectCostForUnits || 0),
    totalInfraProjectCostSumForUnits: Number(row.totalInfraProjectCostSumForUnits || 0),
    totalNonInfraProjectCostSumForUnits: Number(row.totalNonInfraProjectCostSumForUnits || 0),
    totalCentralSupport,
    totalCentralSupportForUnits: totalCentralSupport,
    totalStateSupport,
    totalStateSupportForUnits: totalStateSupport,
    total_central_uc_received: totalCentralUcReceived,
    total_state_uc_received: totalStateUcReceived,
    total_central_uc_pending: Number(row.total_central_uc_pending || 0),
    total_state_uc_pending: Number(row.total_state_uc_pending || 0),
    total_central_uc_submitted: totalCentralUcSubmitted,
    total_state_uc_submitted: totalStateUcSubmitted,
    total_central_uc_yet_to_submit: totalCentralUcYetToSubmit,
    total_state_uc_yet_to_submit: totalStateUcYetToSubmit,
    total_uc_submitted: totalCentralUcSubmitted,
    total_uc_yet_to_submit: totalCentralUcYetToSubmit,
    yet_to_submit: totalCentralUcYetToSubmit,
    uc_submitted: totalCentralUcSubmitted,
    uc_pending: Number(row.total_central_uc_pending || 0),
    totalCentralShareReleased: Number(row.totalCentralShareReleased || 0),
    totalStateShareReleased: Number(row.totalStateShareReleased || 0),
    central_share_utilization_percentage,
    state_share_utilization_percentage,
    statusCounts: {
      totalProjects: totalUnits,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      Completed: !filters.status || filters.status === 'Completed' ? completed : 0,
      WIP: !filters.status || filters.status === 'WIP' ? wip : 0,
      "Not Started": !filters.status || filters.status === 'Not Started' ? notStarted : 0,
      TBD: !filters.status || filters.status === 'TBD' ? tbd : 0,
      Overdue: 0,
    },
    specialStatusCounts: {
      totalProjects: totalUnits,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      BDP: Number(specialRow.bdp || 0),
      "100 Days": Number(specialRow.hundredDays || 0),
      "PMO Monitored": Number(specialRow.pmo || 0),
      "Greater than 150cr": Number(specialRow.gt150cr || 0),
    }
  };
};
const getNigraniLegacyDashboard = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      SUM(total_nigrani_units) AS "totalProjects",
SUM(total_nigrani_units) AS "totalUnits",
SUM(completed_nigrani_units) AS "completed",
SUM(wip_nigrani_units) AS "wip",
SUM(not_started_nigrani_units) AS "notStarted",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN number_of_units - unit_dropped ELSE 0 END) AS "infraUnits",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN number_of_units - unit_dropped ELSE 0 END) AS "nonInfraUnits",
      SUM(total_cost) AS "totalProjectCostSum",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalInfraProjectCostSum",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalNonInfraProjectCostSum",
      SUM(total_cost) AS "totalProjectCost",
      SUM(total_cost) AS "totalProjectCostForUnits",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalInfraProjectCostSumForUnits",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalNonInfraProjectCostSumForUnits",
      SUM(central_share) AS "totalCentralSupport",
      SUM(central_share) AS "totalCentralSupportForUnits",
      SUM(state_share) AS "totalStateSupport",
      SUM(state_share) AS "totalStateSupportForUnits"
      -- SUM(total_uc_received) AS "total_central_uc_received",
      -- SUM(total_uc_received_state) AS "total_state_uc_received",
      -- SUM(central_share - total_uc_received) AS "total_central_uc_pending",
      -- SUM(state_share - total_uc_received_state) AS "total_state_uc_pending",
      -- SUM(total_central_release) AS "totalCentralShareReleased",
      -- SUM(total_state_release) AS "totalStateShareReleased"
    
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
  `;

  const rows = await runLegacyQuery(query, replacements);

  const row = rows[0] || {};
  const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
  const totalProjects = Number(row.totalProjects || 0);  // COUNT(*) = nigrani rows
const totalUnits = Number(row.totalProjects || 0);

 const completed = Number(row.completed || 0);
const wip = Number(row.wip || 0);
const notStarted = Number(row.notStarted || 0);

  const totalCentralSupport = Number(row.totalCentralSupport || 0);
  const totalStateSupport = Number(row.totalStateSupport || 0);
  const totalCentralUcReceived = Number(row.total_central_uc_received || 0);
  const totalStateUcReceived = Number(row.total_state_uc_received || 0);

  const central_share_utilization_percentage = totalCentralSupport > 0 ? (totalCentralUcReceived / totalCentralSupport) * 100 : 0;
  const state_share_utilization_percentage = totalStateSupport > 0 ? (totalStateUcReceived / totalStateSupport) * 100 : 0;

  return {
    totalProjects,
    totalUnits,
    totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    totalDroppedUnits: Number(row.totalDroppedUnits || 0),
    infraUnits: Number(row.infraUnits || 0),
    nonInfraUnits: Number(row.nonInfraUnits || 0),
    totalProjectCostSum: Number(row.totalProjectCostSum || 0),
    totalInfraProjectCostSum: Number(row.totalInfraProjectCostSum || 0),
    totalNonInfraProjectCostSum: Number(row.totalNonInfraProjectCostSum || 0),
    totalProjectCost: Number(row.totalProjectCost || 0),
    totalProjectCostForUnits: Number(row.totalProjectCostForUnits || 0),
    totalInfraProjectCostSumForUnits: Number(row.totalInfraProjectCostSumForUnits || 0),
    totalNonInfraProjectCostSumForUnits: Number(row.totalNonInfraProjectCostSumForUnits || 0),
    totalCentralSupport,
    totalCentralSupportForUnits: totalCentralSupport,
    totalStateSupport,
    totalStateSupportForUnits: totalStateSupport,
    total_central_uc_received: totalCentralUcReceived,
    total_state_uc_received: totalStateUcReceived,
    total_central_uc_pending: Number(row.total_central_uc_pending || 0),
    total_state_uc_pending: Number(row.total_state_uc_pending || 0),
    totalCentralShareReleased: Number(row.totalCentralShareReleased || 0),
    totalStateShareReleased: Number(row.totalStateShareReleased || 0),
    central_share_utilization_percentage,
    state_share_utilization_percentage,
    statusCounts: {
      totalProjects,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      Completed: completed,
      WIP: wip,
      "Not Started": notStarted,
      Overdue: 0,
    },
    specialStatusCounts: {
      totalProjects,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      BDP: 0,
      "100 Days": 0,
      "PMO Monitored": 0,
      "Greater than 150cr": 0,
    }
  };
};

const getPmjvkLegacyDashboardHeaderData = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      SUM(number_of_units) - SUM(unit_dropped) AS "totalProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(units_completed) AS "numberOfCompletedProjects"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
  `;

  const rows = await runLegacyQuery(query, replacements);

  const row = rows[0] || {};
  return {
    numberOfAspirationalBlocks: 0,
    numberOfCompletedProjects: Number(row.numberOfCompletedProjects || 0),
    totalProjects: Number(row.totalProjects || 0),
    totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    totalBeneficiaries: 0,
  };
};

const getNigraniLegacyDashboardHeaderData = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      SUM(total_nigrani_units) AS "totalProjects",
      SUM(completed_nigrani_units) AS "numberOfCompletedProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits"
      
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
  `;

  const rows = await runLegacyQuery(query, replacements);

  const row = rows[0] || {};
  return {
    numberOfAspirationalBlocks: 0,
    numberOfCompletedProjects: Number(row.numberOfCompletedProjects || 0),
    totalProjects: Number(row.totalProjects || 0),
    totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    totalBeneficiaries: 0,
  };
};

const getPmjvkLegacyDashboardSectorWise = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      sector_name AS "sectorName",
      SUM(number_of_units) - SUM(unit_dropped) AS "totalProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(central_share) AS "centralSupportSum",
      SUM(units_completed) AS "totalUnitsCompleted",
      SUM(number_of_units) - SUM(unit_dropped) AS "totalEffectiveUnits",
      SUM(total_cost) AS "totalProjectCost",
      SUM(total_cost) AS "totalProjectCostForUnits",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalInfraProjectCostSumForUnits",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalNonInfraProjectCostSumForUnits",
      SUM(central_share) AS "totalCentralSupport",
      SUM(central_share) AS "totalCentralSupportForUnits",
      SUM(state_share) AS "totalStateSupport",
      SUM(state_share) AS "totalStateSupportForUnits",
      SUM(total_uc_received) AS "totalCentralUcReceivedSum",
      CASE
        WHEN SUM(central_share) > 0
        THEN (SUM(total_uc_received) / SUM(central_share)) * 100
        ELSE 0
      END AS "financialProgressPercent"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY sector_name
    ORDER BY sector_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdMap = allSectors.reduce((acc, s) => {
    acc[s.Id] = s;
    return acc;
  }, {});
  const sectorNameIdMap = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const aggregatedMap = new Map();

  for (const r of rows) {
    const rawKey = (r.sectorName || "").toUpperCase().trim();
    let sectorId = null;
    let sectorName = "Unknown";

    if (rawKey) {
      if (sectorNameIdMap[rawKey]) {
        sectorId = sectorNameIdMap[rawKey];
      } else if (rawKey === "ANIMAL HUSBANDRY") {
        sectorId = sectorNameIdMap["ANIMAL HUSBANDARY"];
      } else if (rawKey === "OTHERS") {
        sectorId = sectorNameIdMap["OTHERS/MISC"] || sectorNameIdMap["MISC"];
      } else if (rawKey === "OTHER CI") {
        sectorId = sectorNameIdMap["OTHER COMMUNITY INFRASTRUCTURE"];
      }

      if (sectorId && sectorIdMap[sectorId]) {
        sectorName = sectorIdMap[sectorId].name;
      } else {
        sectorId = null;
        sectorName = "Unknown";
      }
    }

    const key = sectorId || "UNKNOWN";
    if (!aggregatedMap.has(key)) {
      aggregatedMap.set(key, {
        sectorId,
        sectorName,
        totalProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        centralSupportSum: 0,
        totalUnitsCompleted: 0,
        totalEffectiveUnits: 0,
        totalProjectCost: 0,
        totalProjectCostForUnits: 0,
        totalInfraProjectCostSumForUnits: 0,
        totalNonInfraProjectCostSumForUnits: 0,
        totalCentralSupport: 0,
        totalCentralSupportForUnits: 0,
        totalStateSupport: 0,
        totalStateSupportForUnits: 0,
        totalCentralUcReceivedSum: 0,
      });
    }

    const acc = aggregatedMap.get(key);
    acc.totalProjects += Number(r.totalProjects || 0);
    acc.totalGeoTaggedUnits += Number(r.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(r.totalNonGeoTaggedUnits || 0);
    acc.centralSupportSum += Number(r.centralSupportSum || 0);
    acc.totalUnitsCompleted += Number(r.totalUnitsCompleted || 0);
    acc.totalEffectiveUnits += Number(r.totalEffectiveUnits || 0);
    acc.totalProjectCost += Number(r.totalProjectCost || 0);
    acc.totalProjectCostForUnits += Number(r.totalProjectCostForUnits || 0);
    acc.totalInfraProjectCostSumForUnits += Number(r.totalInfraProjectCostSumForUnits || 0);
    acc.totalNonInfraProjectCostSumForUnits += Number(r.totalNonInfraProjectCostSumForUnits || 0);
    acc.totalCentralSupport += Number(r.totalCentralSupport || 0);
    acc.totalCentralSupportForUnits += Number(r.totalCentralSupportForUnits || 0);
    acc.totalStateSupport += Number(r.totalStateSupport || 0);
    acc.totalStateSupportForUnits += Number(r.totalStateSupportForUnits || 0);
    acc.totalCentralUcReceivedSum += Number(r.totalCentralUcReceivedSum || 0);
  }

  const allProjectsCount = Array.from(aggregatedMap.values()).reduce((sum, r) => sum + r.totalProjects, 0);

  const sectorWiseProgress = Array.from(aggregatedMap.values()).map((acc) => {
    const totalProjectsPercentage = allProjectsCount > 0 ? (acc.totalProjects / allProjectsCount) * 100 : 0;
    const physicalProgressPercent = acc.totalEffectiveUnits > 0 ? (acc.totalUnitsCompleted / acc.totalEffectiveUnits) * 100 : 0;
    const financialProgressPercent = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceivedSum / acc.totalCentralSupport) * 100 : 0;

    return {
      sectorId: acc.sectorId,
      sectorName: acc.sectorName,
      totalProjects: acc.totalProjects,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalProjectsPercentage,
      centralSupportSum: acc.centralSupportSum,
      totalUnitsCompleted: acc.totalUnitsCompleted,
      totalEffectiveUnits: acc.totalEffectiveUnits,
      financialProgressPercent,
      physicalProgressPercent,
      totalProjectCost: acc.totalProjectCost,
      totalProjectCostForUnits: acc.totalProjectCostForUnits,
      totalInfraProjectCostSumForUnits: acc.totalInfraProjectCostSumForUnits,
      totalNonInfraProjectCostSumForUnits: acc.totalNonInfraProjectCostSumForUnits,
      totalCentralSupport: acc.totalCentralSupport,
      totalCentralSupportForUnits: acc.totalCentralSupportForUnits,
      totalStateSupport: acc.totalStateSupport,
      totalStateSupportForUnits: acc.totalStateSupportForUnits,
    };
  });

  const filteredProgress = sectorWiseProgress.filter(s => s.sectorId !== null);

  filteredProgress.sort((a, b) => b.totalProjectCost - a.totalProjectCost);

  return {
    totalProjects: allProjectsCount,
    sectorWiseProgress: filteredProgress,
  };
};

const getNigraniLegacyDashboardSectorWise = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      sector_name AS "sectorName",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(total_nigrani_units) AS "totalProjects",
SUM(completed_nigrani_units) AS "totalUnitsCompleted",
SUM(total_nigrani_units) AS "totalEffectiveUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(central_share) AS "centralSupportSum",
      SUM(total_cost) AS "totalProjectCost",
      SUM(total_cost) AS "totalProjectCostForUnits",
      SUM(CASE WHEN COALESCE(pq_project_type, '') <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalInfraProjectCostSumForUnits",
      SUM(CASE WHEN pq_project_type = 'Non Civil works- Bicycle/ furniture/ Equipment/ Training' THEN total_cost ELSE 0 END) AS "totalNonInfraProjectCostSumForUnits",
      SUM(central_share) AS "totalCentralSupport",
      SUM(central_share) AS "totalCentralSupportForUnits",
      SUM(state_share) AS "totalStateSupport",
      SUM(state_share) AS "totalStateSupportForUnits",
      SUM(total_uc_received) AS "totalCentralUcReceivedSum",
      CASE
        WHEN SUM(central_share) > 0
        THEN (SUM(total_uc_received) / SUM(central_share)) * 100
        ELSE 0
      END AS "financialProgressPercent"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY sector_name
    ORDER BY sector_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdMap = allSectors.reduce((acc, s) => {
    acc[s.Id] = s;
    return acc;
  }, {});
  const sectorNameIdMap = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const aggregatedMap = new Map();

  for (const r of rows) {
    const rawKey = (r.sectorName || "").toUpperCase().trim();
    let sectorId = null;
    let sectorName = "Unknown";

    if (rawKey) {
      if (sectorNameIdMap[rawKey]) {
        sectorId = sectorNameIdMap[rawKey];
      } else if (rawKey === "ANIMAL HUSBANDRY") {
        sectorId = sectorNameIdMap["ANIMAL HUSBANDARY"];
      } else if (rawKey === "OTHERS") {
        sectorId = sectorNameIdMap["OTHERS/MISC"] || sectorNameIdMap["MISC"];
      } else if (rawKey === "OTHER CI") {
        sectorId = sectorNameIdMap["OTHER COMMUNITY INFRASTRUCTURE"];
      }

      if (sectorId && sectorIdMap[sectorId]) {
        sectorName = sectorIdMap[sectorId].name;
      } else {
        sectorId = null;
        sectorName = "Unknown";
      }
    }

    const key = sectorId || "UNKNOWN";
    if (!aggregatedMap.has(key)) {
      aggregatedMap.set(key, {
        sectorId,
        sectorName,
        totalProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        centralSupportSum: 0,
        totalUnitsCompleted: 0,
        totalEffectiveUnits: 0,
        totalProjectCost: 0,
        totalProjectCostForUnits: 0,
        totalInfraProjectCostSumForUnits: 0,
        totalNonInfraProjectCostSumForUnits: 0,
        totalCentralSupport: 0,
        totalCentralSupportForUnits: 0,
        totalStateSupport: 0,
        totalStateSupportForUnits: 0,
        totalCentralUcReceivedSum: 0,
      });
    }

    const acc = aggregatedMap.get(key);
    acc.totalProjects += Number(r.totalProjects || 0);
    acc.totalGeoTaggedUnits += Number(r.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(r.totalNonGeoTaggedUnits || 0);
    acc.centralSupportSum += Number(r.centralSupportSum || 0);
    acc.totalUnitsCompleted += Number(r.totalUnitsCompleted || 0);
    acc.totalEffectiveUnits += Number(r.totalEffectiveUnits || 0);
    acc.totalProjectCost += Number(r.totalProjectCost || 0);
    acc.totalProjectCostForUnits += Number(r.totalProjectCostForUnits || 0);
    acc.totalInfraProjectCostSumForUnits += Number(r.totalInfraProjectCostSumForUnits || 0);
    acc.totalNonInfraProjectCostSumForUnits += Number(r.totalNonInfraProjectCostSumForUnits || 0);
    acc.totalCentralSupport += Number(r.totalCentralSupport || 0);
    acc.totalCentralSupportForUnits += Number(r.totalCentralSupportForUnits || 0);
    acc.totalStateSupport += Number(r.totalStateSupport || 0);
    acc.totalStateSupportForUnits += Number(r.totalStateSupportForUnits || 0);
    acc.totalCentralUcReceivedSum += Number(r.totalCentralUcReceivedSum || 0);
  }

  const allProjectsCount = Array.from(aggregatedMap.values()).reduce((sum, r) => sum + r.totalProjects, 0);

  const sectorWiseProgress = Array.from(aggregatedMap.values()).map((acc) => {
    const totalProjectsPercentage = allProjectsCount > 0 ? (acc.totalProjects / allProjectsCount) * 100 : 0;
    const physicalProgressPercent = acc.totalEffectiveUnits > 0 ? (acc.totalUnitsCompleted / acc.totalEffectiveUnits) * 100 : 0;
    const financialProgressPercent = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceivedSum / acc.totalCentralSupport) * 100 : 0;

    return {
      sectorId: acc.sectorId,
      sectorName: acc.sectorName,
      totalProjects: acc.totalProjects,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalProjectsPercentage,
      centralSupportSum: acc.centralSupportSum,
      totalUnitsCompleted: acc.totalUnitsCompleted,
      totalEffectiveUnits: acc.totalEffectiveUnits,
      financialProgressPercent,
      physicalProgressPercent,
      totalProjectCost: acc.totalProjectCost,
      totalProjectCostForUnits: acc.totalProjectCostForUnits,
      totalInfraProjectCostSumForUnits: acc.totalInfraProjectCostSumForUnits,
      totalNonInfraProjectCostSumForUnits: acc.totalNonInfraProjectCostSumForUnits,
      totalCentralSupport: acc.totalCentralSupport,
      totalCentralSupportForUnits: acc.totalCentralSupportForUnits,
      totalStateSupport: acc.totalStateSupport,
      totalStateSupportForUnits: acc.totalStateSupportForUnits,
    };
  });

  const filteredProgress = sectorWiseProgress.filter(s => s.sectorId !== null);

  filteredProgress.sort((a, b) => b.totalProjectCost - a.totalProjectCost);

  return {
    totalProjects: allProjectsCount,
    sectorWiseProgress: filteredProgress,
  };
};

const getPmjvkLegacyStatewiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      state_name AS "stateName",
      SUM(number_of_units) - SUM(unit_dropped) AS "totalProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(units_completed) AS "completedProjects",
      SUM(work_in_progress_units) AS "wipProjects",
      SUM(units_not_started) AS "notStartedProjects",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived",
      SUM(total_central_release) AS "totalCentralRelease"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY state_name
    ORDER BY state_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const stateMap = new Map();
  for (const row of rows) {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    const totalProjectCost = Number(row.totalProjectCost || 0);
    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);
    const totalCentralRelease = Number(row.totalCentralRelease || 0);

    let resolvedStateId = null;
    let resolvedStateName = row.stateName || "Unknown";

    if (row.stateName) {
      const cleanName = row.stateName.toUpperCase().trim();
      if (cleanName === "TAMILNADU") {
        resolvedStateId = '1151d62640264d7';
        resolvedStateName = 'Tamilnadu';
      } else if (cleanName === "TAMIL NADU" || cleanName === "TAMIL NADU ") {
        resolvedStateId = '6e1368129c0f401';
        resolvedStateName = 'TAMIL NADU';
      } else if (cleanName === "ANDAMAN & NICOBAR" || cleanName === "ANDAMAN AND NICOBAR") {
        resolvedStateId = '8079f6757d8c447';
        resolvedStateName = 'Andaman & Nicobar';
      } else if (cleanName === "ANDAMAN AND NICOBAR ISLANDS" || cleanName === "ANDAMAN & NICOBAR ISLANDS") {
        resolvedStateId = '5eeded98f366485';
        resolvedStateName = 'ANDAMAN AND NICOBAR ISLANDS';
      } else if (cleanName === "PONDICHERRY") {
        resolvedStateId = 'a95b9ce48e46472';
        resolvedStateName = 'PONDICHERRY';
      } else if (cleanName === "PUDUCHERRY") {
        resolvedStateId = '5f930ca62e42460';
        resolvedStateName = 'PUDUCHERRY';
      } else if (cleanName === "JAMMU & KASHMIR" || row.stateName.trim() === "Jammu & Kashmir") {
        resolvedStateId = 'ede86b64dafc40a';
        resolvedStateName = 'Jammu & Kashmir';
      } else if (cleanName === "JAMMU AND KASHMIR") {
        resolvedStateId = 'e8ad12c8a0044df';
        resolvedStateName = 'JAMMU AND KASHMIR';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI") {
        resolvedStateId = '19903f086739496';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU") {
        resolvedStateId = '79cfe039e8bb4a0';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU';
      } else if (cleanName === "WEST BENGAL") {
        resolvedStateId = '8f7dfb22a259400';
        resolvedStateName = 'WEST BENGAL';
      } else if (cleanName === "UTTAR PRADESH" || cleanName === "UTTARP.") {
        resolvedStateId = '5871cfd38d464a6';
        resolvedStateName = 'UTTAR PRADESH';
      } else {
        const found = allStates.find(s => s.name.toUpperCase().trim() === cleanName);
        if (found) {
          resolvedStateId = found.Id;
          resolvedStateName = found.name;
        }
      }
    }

    const key = resolvedStateId || ('UNKNOWN_' + resolvedStateName.toUpperCase().trim());
    if (!stateMap.has(key)) {
      stateMap.set(key, {
        stateName: resolvedStateName,
        stateId: resolvedStateId,
        totalProjects: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        totalDroppedUnits: 0,
        totalCentralRelease: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const acc = stateMap.get(key);
    acc.totalProjects += totalProjects;
    acc.completedProjects += completedProjects;
    acc.wipProjects += wipProjects;
    acc.notStartedProjects += notStartedProjects;
    acc.totalGeoTaggedUnits += Number(row.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(row.totalNonGeoTaggedUnits || 0);
    acc.totalDroppedUnits += totalDroppedUnits;
    acc.totalCentralRelease += totalCentralRelease;
    acc.totalProjectCost += totalProjectCost;
    acc.totalCentralSupport += totalCentralSupport;
    acc.totalStateSupport += totalStateSupport;
    acc.totalCentralUcReceived += totalCentralUcReceived;
    acc.totalStateUcReceived += totalStateUcReceived;
  }

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const totalCentralUcPending = Number(Math.max(0, acc.totalCentralSupport - acc.totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, acc.totalStateSupport - acc.totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceived / acc.totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = acc.totalStateSupport > 0 ? (acc.totalStateUcReceived / acc.totalStateSupport) * 100 : 0;

    return {
      stateName: acc.stateName,
      stateId: acc.stateId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalDroppedUnits: acc.totalDroppedUnits,
      totalCentralRelease: Number(acc.totalCentralRelease.toFixed(2)),
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      totalProjectCostForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalInfraProjectCostSumForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: Number(acc.totalCentralSupport.toFixed(2)),
      totalCentralSupportForUnits: Number(acc.totalCentralSupport.toFixed(2)),
      totalStateSupport: Number(acc.totalStateSupport.toFixed(2)),
      totalStateSupportForUnits: Number(acc.totalStateSupport.toFixed(2)),
      total_central_uc_received: Number(acc.totalCentralUcReceived.toFixed(2)),
      total_state_uc_received: Number(acc.totalStateUcReceived.toFixed(2)),
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  stateWise.sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return a.stateName.localeCompare(b.stateName);
  });

  const overall = stateWise.reduce(
    (acc, s) => {
      acc.totalProjects += s.totalProjects;
      acc.completedProjects += s.completedProjects;
      acc.wipProjects += s.wipProjects;
      acc.notStartedProjects += s.notStartedProjects;
      acc.totalGeoTaggedUnits += s.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += s.totalNonGeoTaggedUnits;
      acc.totalDroppedUnits += s.totalDroppedUnits;
      acc.totalCentralRelease = Number((acc.totalCentralRelease + s.totalCentralRelease).toFixed(2));
      acc.totalProjectCost = Number((acc.totalProjectCost + s.totalProjectCost).toFixed(2));
      acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + s.totalProjectCostForUnits).toFixed(2));
      acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + s.totalInfraProjectCostSumForUnits).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + s.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + s.totalCentralSupportForUnits).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + s.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + s.totalStateSupportForUnits).toFixed(2));
      acc.total_central_uc_received = Number((acc.total_central_uc_received + s.total_central_uc_received).toFixed(2));
      acc.total_state_uc_received = Number((acc.total_state_uc_received + s.total_state_uc_received).toFixed(2));
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalDroppedUnits: 0, totalCentralRelease: 0, totalProjectCost: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
    }
  );

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    stateWise,
  };
};

const getNigraniLegacyStatewiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      state_name AS "stateName",
      SUM(total_nigrani_units) AS "totalProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(completed_nigrani_units) AS "completedProjects",
      SUM(wip_nigrani_units) AS "wipProjects",
      SUM(not_started_nigrani_units) AS "notStartedProjects",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived",
      SUM(total_central_release) AS "totalCentralRelease"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY state_name
    ORDER BY state_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const stateMap = new Map();
  for (const row of rows) {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    const totalProjectCost = Number(row.totalProjectCost || 0);
    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);
    const totalCentralRelease = Number(row.totalCentralRelease || 0);

    let resolvedStateId = null;
    let resolvedStateName = row.stateName || "Unknown";

    if (row.stateName) {
      const cleanName = row.stateName.toUpperCase().trim();
      if (cleanName === "TAMILNADU") {
        resolvedStateId = '1151d62640264d7';
        resolvedStateName = 'Tamilnadu';
      } else if (cleanName === "TAMIL NADU" || cleanName === "TAMIL NADU ") {
        resolvedStateId = '6e1368129c0f401';
        resolvedStateName = 'TAMIL NADU';
      } else if (cleanName === "ANDAMAN & NICOBAR" || cleanName === "ANDAMAN AND NICOBAR") {
        resolvedStateId = '8079f6757d8c447';
        resolvedStateName = 'Andaman & Nicobar';
      } else if (cleanName === "ANDAMAN AND NICOBAR ISLANDS" || cleanName === "ANDAMAN & NICOBAR ISLANDS") {
        resolvedStateId = '5eeded98f366485';
        resolvedStateName = 'ANDAMAN AND NICOBAR ISLANDS';
      } else if (cleanName === "PONDICHERRY") {
        resolvedStateId = 'a95b9ce48e46472';
        resolvedStateName = 'PONDICHERRY';
      } else if (cleanName === "PUDUCHERRY") {
        resolvedStateId = '5f930ca62e42460';
        resolvedStateName = 'PUDUCHERRY';
      } else if (cleanName === "JAMMU & KASHMIR" || row.stateName.trim() === "Jammu & Kashmir") {
        resolvedStateId = 'ede86b64dafc40a';
        resolvedStateName = 'Jammu & Kashmir';
      } else if (cleanName === "JAMMU AND KASHMIR") {
        resolvedStateId = 'e8ad12c8a0044df';
        resolvedStateName = 'JAMMU AND KASHMIR';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI") {
        resolvedStateId = '19903f086739496';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU") {
        resolvedStateId = '79cfe039e8bb4a0';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU';
      } else if (cleanName === "WEST BENGAL") {
        resolvedStateId = '8f7dfb22a259400';
        resolvedStateName = 'WEST BENGAL';
      } else if (cleanName === "UTTAR PRADESH" || cleanName === "UTTARP.") {
        resolvedStateId = '5871cfd38d464a6';
        resolvedStateName = 'UTTAR PRADESH';
      } else {
        const found = allStates.find(s => s.name.toUpperCase().trim() === cleanName);
        if (found) {
          resolvedStateId = found.Id;
          resolvedStateName = found.name;
        }
      }
    }

    const key = resolvedStateId || ('UNKNOWN_' + resolvedStateName.toUpperCase().trim());
    if (!stateMap.has(key)) {
      stateMap.set(key, {
        stateName: resolvedStateName,
        stateId: resolvedStateId,
        totalProjects: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        totalDroppedUnits: 0,
        totalCentralRelease: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const acc = stateMap.get(key);
    acc.totalProjects += totalProjects;
    acc.completedProjects += completedProjects;
    acc.wipProjects += wipProjects;
    acc.notStartedProjects += notStartedProjects;
    acc.totalGeoTaggedUnits += Number(row.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(row.totalNonGeoTaggedUnits || 0);
    acc.totalDroppedUnits += totalDroppedUnits;
    acc.totalCentralRelease += totalCentralRelease;
    acc.totalProjectCost += totalProjectCost;
    acc.totalCentralSupport += totalCentralSupport;
    acc.totalStateSupport += totalStateSupport;
    acc.totalCentralUcReceived += totalCentralUcReceived;
    acc.totalStateUcReceived += totalStateUcReceived;
  }

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const totalCentralUcPending = Number(Math.max(0, acc.totalCentralSupport - acc.totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, acc.totalStateSupport - acc.totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceived / acc.totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = acc.totalStateSupport > 0 ? (acc.totalStateUcReceived / acc.totalStateSupport) * 100 : 0;

    return {
      stateName: acc.stateName,
      stateId: acc.stateId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalDroppedUnits: acc.totalDroppedUnits,
      totalCentralRelease: Number(acc.totalCentralRelease.toFixed(2)),
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      totalProjectCostForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalInfraProjectCostSumForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: Number(acc.totalCentralSupport.toFixed(2)),
      totalCentralSupportForUnits: Number(acc.totalCentralSupport.toFixed(2)),
      totalStateSupport: Number(acc.totalStateSupport.toFixed(2)),
      totalStateSupportForUnits: Number(acc.totalStateSupport.toFixed(2)),
      total_central_uc_received: Number(acc.totalCentralUcReceived.toFixed(2)),
      total_state_uc_received: Number(acc.totalStateUcReceived.toFixed(2)),
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  stateWise.sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return a.stateName.localeCompare(b.stateName);
  });

  const overall = stateWise.reduce(
    (acc, s) => {
      acc.totalProjects += s.totalProjects;
      acc.completedProjects += s.completedProjects;
      acc.wipProjects += s.wipProjects;
      acc.notStartedProjects += s.notStartedProjects;
      acc.totalGeoTaggedUnits += s.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += s.totalNonGeoTaggedUnits;
      acc.totalDroppedUnits += s.totalDroppedUnits;
      acc.totalCentralRelease = Number((acc.totalCentralRelease + s.totalCentralRelease).toFixed(2));
      acc.totalProjectCost = Number((acc.totalProjectCost + s.totalProjectCost).toFixed(2));
      acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + s.totalProjectCostForUnits).toFixed(2));
      acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + s.totalInfraProjectCostSumForUnits).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + s.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + s.totalCentralSupportForUnits).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + s.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + s.totalStateSupportForUnits).toFixed(2));
      acc.total_central_uc_received = Number((acc.total_central_uc_received + s.total_central_uc_received).toFixed(2));
      acc.total_state_uc_received = Number((acc.total_state_uc_received + s.total_state_uc_received).toFixed(2));
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalDroppedUnits: 0, totalCentralRelease: 0, totalProjectCost: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
    }
  );

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    stateWise,
  };
};

const getPmjvkLegacyDistrictwiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      disc_name AS "districtName",
      SUM(number_of_units) - SUM(unit_dropped) AS "totalProjects",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(units_completed) AS "completedProjects",
      SUM(work_in_progress_units) AS "wipProjects",
      SUM(units_not_started) AS "notStartedProjects",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY disc_name
    ORDER BY disc_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  
  const districtMap = new Map();
  for (const row of rows) {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    const totalProjectCost = Number(row.totalProjectCost || 0);
    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);

    let resolvedDistrictId = null;
    let resolvedDistrictName = row.districtName || "Unknown";

    if (row.districtName) {
      const cleanName = row.districtName.toUpperCase().trim();
      const found = allDistricts.find(d => d.name.toUpperCase().trim() === cleanName);
      if (found) {
        resolvedDistrictId = found.Id;
        resolvedDistrictName = found.name;
      }
    }

    const key = resolvedDistrictId || ('UNKNOWN_' + resolvedDistrictName.toUpperCase().trim());
    if (!districtMap.has(key)) {
      districtMap.set(key, {
        districtName: resolvedDistrictName,
        districtId: resolvedDistrictId,
        totalProjects: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const acc = districtMap.get(key);
    acc.totalProjects += totalProjects;
    acc.completedProjects += completedProjects;
    acc.wipProjects += wipProjects;
    acc.notStartedProjects += notStartedProjects;
    acc.totalGeoTaggedUnits += Number(row.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(row.totalNonGeoTaggedUnits || 0);
    acc.totalProjectCost += totalProjectCost;
    acc.totalCentralSupport += totalCentralSupport;
    acc.totalStateSupport += totalStateSupport;
    acc.totalCentralUcReceived += totalCentralUcReceived;
    acc.totalStateUcReceived += totalStateUcReceived;
  }

  const districtWise = Array.from(districtMap.values()).map((acc) => {
    const totalCentralUcPending = Number(Math.max(0, acc.totalCentralSupport - acc.totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, acc.totalStateSupport - acc.totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceived / acc.totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = acc.totalStateSupport > 0 ? (acc.totalStateUcReceived / acc.totalStateSupport) * 100 : 0;

    return {
      districtName: acc.districtName,
      districtId: acc.districtId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      totalProjectCostForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalInfraProjectCostSumForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: Number(acc.totalCentralSupport.toFixed(2)),
      totalCentralSupportForUnits: Number(acc.totalCentralSupport.toFixed(2)),
      totalStateSupport: Number(acc.totalStateSupport.toFixed(2)),
      totalStateSupportForUnits: Number(acc.totalStateSupport.toFixed(2)),
      total_central_uc_received: Number(acc.totalCentralUcReceived.toFixed(2)),
      total_state_uc_received: Number(acc.totalStateUcReceived.toFixed(2)),
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  districtWise.sort((a, b) => b.totalCentralSupport - a.totalCentralSupport);

  const overall = districtWise.reduce(
    (acc, d) => {
      acc.totalProjects += d.totalProjects;
      acc.completedProjects += d.completedProjects;
      acc.wipProjects += d.wipProjects;
      acc.notStartedProjects += d.notStartedProjects;
      acc.totalGeoTaggedUnits += d.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += d.totalNonGeoTaggedUnits;
      acc.totalProjectCost = Number((acc.totalProjectCost + d.totalProjectCost).toFixed(2));
      acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + d.totalProjectCostForUnits).toFixed(2));
      acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + d.totalInfraProjectCostSumForUnits).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + d.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + d.totalCentralSupportForUnits).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + d.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + d.totalStateSupportForUnits).toFixed(2));
      acc.total_central_uc_received = Number((acc.total_central_uc_received + d.total_central_uc_received).toFixed(2));
      acc.total_state_uc_received = Number((acc.total_state_uc_received + d.total_state_uc_received).toFixed(2));
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalProjectCost: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
    }
  );

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    districtWise,
  };
};
const getNigraniLegacyDistrictwiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      disc_name AS "districtName",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(total_nigrani_units) AS "totalProjects",
SUM(completed_nigrani_units) AS "completedProjects",
SUM(wip_nigrani_units) AS "wipProjects",
SUM(not_started_nigrani_units) AS "notStartedProjects",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY disc_name
    ORDER BY disc_name ASC
  `;

  const rows = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  
  const districtMap = new Map();
  for (const row of rows) {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    const totalProjectCost = Number(row.totalProjectCost || 0);
    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);

    let resolvedDistrictId = null;
    let resolvedDistrictName = row.districtName || "Unknown";

    if (row.districtName) {
      const cleanName = row.districtName.toUpperCase().trim();
      const found = allDistricts.find(d => d.name.toUpperCase().trim() === cleanName);
      if (found) {
        resolvedDistrictId = found.Id;
        resolvedDistrictName = found.name;
      }
    }

    const key = resolvedDistrictId || ('UNKNOWN_' + resolvedDistrictName.toUpperCase().trim());
    if (!districtMap.has(key)) {
      districtMap.set(key, {
        districtName: resolvedDistrictName,
        districtId: resolvedDistrictId,
        totalProjects: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const acc = districtMap.get(key);
    acc.totalProjects += totalProjects;
    acc.completedProjects += completedProjects;
    acc.wipProjects += wipProjects;
    acc.notStartedProjects += notStartedProjects;
    acc.totalGeoTaggedUnits += Number(row.totalGeoTaggedUnits || 0);
    acc.totalNonGeoTaggedUnits += Number(row.totalNonGeoTaggedUnits || 0);
    acc.totalProjectCost += totalProjectCost;
    acc.totalCentralSupport += totalCentralSupport;
    acc.totalStateSupport += totalStateSupport;
    acc.totalCentralUcReceived += totalCentralUcReceived;
    acc.totalStateUcReceived += totalStateUcReceived;
  }

  const districtWise = Array.from(districtMap.values()).map((acc) => {
    const totalCentralUcPending = Number(Math.max(0, acc.totalCentralSupport - acc.totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, acc.totalStateSupport - acc.totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = acc.totalCentralSupport > 0 ? (acc.totalCentralUcReceived / acc.totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = acc.totalStateSupport > 0 ? (acc.totalStateUcReceived / acc.totalStateSupport) * 100 : 0;

    return {
      districtName: acc.districtName,
      districtId: acc.districtId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
      totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      totalProjectCostForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalInfraProjectCostSumForUnits: Number(acc.totalProjectCost.toFixed(2)),
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: Number(acc.totalCentralSupport.toFixed(2)),
      totalCentralSupportForUnits: Number(acc.totalCentralSupport.toFixed(2)),
      totalStateSupport: Number(acc.totalStateSupport.toFixed(2)),
      totalStateSupportForUnits: Number(acc.totalStateSupport.toFixed(2)),
      total_central_uc_received: Number(acc.totalCentralUcReceived.toFixed(2)),
      total_state_uc_received: Number(acc.totalStateUcReceived.toFixed(2)),
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  districtWise.sort((a, b) => {
    if (a.districtName === "Unknown") return 1;
    if (b.districtName === "Unknown") return -1;
    return a.districtName.localeCompare(b.districtName);
  });

  const overall = districtWise.reduce(
    (acc, d) => {
      acc.totalProjects += d.totalProjects;
      acc.completedProjects += d.completedProjects;
      acc.wipProjects += d.wipProjects;
      acc.notStartedProjects += d.notStartedProjects;
      acc.totalGeoTaggedUnits += d.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += d.totalNonGeoTaggedUnits;
      acc.totalProjectCost = Number((acc.totalProjectCost + d.totalProjectCost).toFixed(2));
      acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + d.totalProjectCostForUnits).toFixed(2));
      acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + d.totalInfraProjectCostSumForUnits).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + d.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + d.totalCentralSupportForUnits).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + d.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + d.totalStateSupportForUnits).toFixed(2));
      acc.total_central_uc_received = Number((acc.total_central_uc_received + d.total_central_uc_received).toFixed(2));
      acc.total_state_uc_received = Number((acc.total_state_uc_received + d.total_state_uc_received).toFixed(2));
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalProjectCost: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
    }
  );

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    districtWise,
  };
};

const getPmjvkLegacyYearwiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const yearUpToSql = filters.yearUpTo ? ` AND year_approval <= '${filters.yearUpTo}'` : "";
  const yearFromSql = filters.yearFrom ? ` AND year_approval >= '${filters.yearFrom}'` : "";
  const query = `
    ${cte}
    SELECT
      year_approval AS "year",
      SUM(number_of_units) AS "totalProjects",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(units_completed) AS "completedProjects",
      SUM(work_in_progress_units) AS "wipProjects",
      SUM(units_not_started) AS "notStartedProjects"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql} ${yearUpToSql} ${yearFromSql}
    GROUP BY year_approval
    ORDER BY year_approval DESC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const yearWise = rows.map((row) => {
    const totalProjects = Number(row.totalProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    return {
      year: row.year || "Unknown",
      totalProjects,
      totalDroppedUnits,
      completedProjects,
      wipProjects,
      notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    };
  });

  const overall = yearWise.reduce(
    (acc, y) => {
      acc.totalProjects += y.totalProjects;
      acc.totalDroppedUnits += y.totalDroppedUnits;
      acc.completedProjects += y.completedProjects;
      acc.wipProjects += y.wipProjects;
      acc.notStartedProjects += y.notStartedProjects;
      acc.totalGeoTaggedUnits += y.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += y.totalNonGeoTaggedUnits;
      return acc;
    },
    {
      totalProjects: 0, totalDroppedUnits: 0, completedProjects: 0, wipProjects: 0,
      notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
    }
  );

  return {
    overall,
    yearWise,
  };
};
const getNigraniLegacyYearwiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      year_approval AS "year",
      SUM(geotagged) AS "totalGeoTaggedUnits",
      SUM(non_geotagged) AS "totalNonGeoTaggedUnits",
      SUM(total_nigrani_units) AS "totalProjects",
SUM(completed_nigrani_units) AS "completedProjects",
SUM(wip_nigrani_units) AS "wipProjects",
SUM(not_started_nigrani_units) AS "notStartedProjects"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY year_approval
    ORDER BY year_approval DESC
  `;

  const rows = await runLegacyQuery(query, replacements);

  const yearWise = rows.map((row) => {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);

    return {
      year: row.year || "Unknown",
      totalProjects,
      completedProjects,
      wipProjects,
      notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    };
  });

  const overall = yearWise.reduce(
    (acc, y) => {
      acc.totalProjects += y.totalProjects;
      acc.completedProjects += y.completedProjects;
      acc.wipProjects += y.wipProjects;
      acc.notStartedProjects += y.notStartedProjects;
      acc.totalGeoTaggedUnits += y.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += y.totalNonGeoTaggedUnits;
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
    }
  );

  return {
    overall,
    yearWise,
  };
};

const getPmjvkLegacyStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } =
    await getLegacyCteSqlAndReplacements(filters);

  const query = `
    ${cte}
    SELECT
      state_name AS "stateName",
      SUM(LEAST(
        COALESCE(geotagged, 0),
        GREATEST(number_of_units - unit_dropped, 0)
      ))::int AS "geoTagged",
      SUM(GREATEST(number_of_units - unit_dropped, 0))::int AS "total",
      SUM(LEAST(
        COALESCE(field_officer_assigned, 0),
        GREATEST(number_of_units - unit_dropped, 0)
      ))::int AS "fieldOfficerAssigned"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
      AND (project_type NOT ILIKE 'IAY' OR project_type IS NULL)
      AND (pq_project_type NOT IN ('Non Civil works- Bicycle/ furniture/ Equipment/ Training', 'HandPump','IAY') OR pq_project_type IS NULL)
    GROUP BY state_name
  `;

  const rows = await runLegacyQuery(query, replacements);
  const allStates = await db.states.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const statesByName = new Map(
    allStates.map((state) => [state.name.toUpperCase().trim(), state])
  );
  const legacyStateAliases = new Map([
    ["TAMILNADU", "1151d62640264d7"],
    ["ANDAMAN & NICOBAR", "8079f6757d8c447"],
    ["ANDAMAN AND NICOBAR", "8079f6757d8c447"],
    ["PONDICHERRY", "a95b9ce48e46472"],
    ["JAMMU & KASHMIR", "ede86b64dafc40a"],
    ["UTTARP.", "5871cfd38d464a6"],
  ]);
  const statesById = new Map(allStates.map((state) => [state.Id, state]));
  const stateMap = new Map();

  for (const row of rows) {
    const rawStateName = row.stateName || "Unknown";
    const normalizedStateName = rawStateName.toUpperCase().trim();
    const aliasStateId = legacyStateAliases.get(normalizedStateName);
    const resolvedState =
      (aliasStateId && statesById.get(aliasStateId)) ||
      statesByName.get(normalizedStateName);
    const stateId = resolvedState?.Id || null;
    const stateName = resolvedState?.name || rawStateName;
    const key = stateId || `UNKNOWN_${normalizedStateName}`;
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const total = parseInt(row.total || 0, 10);
    const fieldOfficerAssigned = parseInt(row.fieldOfficerAssigned || 0, 10);

    if (!stateMap.has(key)) {
      stateMap.set(key, {
        stateId,
        stateName,
        geoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
      });
    }

    const state = stateMap.get(key);
    state.geoTagged += geoTagged;
    state.total += total;
    state.fieldOfficerAssigned += fieldOfficerAssigned;
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;

  const stateWise = Array.from(stateMap.values()).map((state) => {
    const geoTagged = state.geoTagged;
    const total = state.total;
    const nonGeoTagged = Math.max(0, total - geoTagged);
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = state.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;
    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;

    return {
      stateId: state.stateId,
      stateName: state.stateName,
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
      percentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned,
    };
  });

  stateWise.sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return b.geoTagged - a.geoTagged;
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const totalFieldOfficerNotAssigned = Math.max(0, overallTotal - totalFieldOfficerAssigned);
  const overallPercentageFieldOfficerAssigned = overallTotal > 0 ? Number(((totalFieldOfficerAssigned / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageFieldOfficerNotAssigned = overallTotal > 0 ? Number(((totalFieldOfficerNotAssigned / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
      totalFieldOfficerAssignedUnits: totalFieldOfficerAssigned,
      totalFieldOfficerNotAssigned: totalFieldOfficerNotAssigned,
      percentageFieldOfficerAssigned: overallPercentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned: overallPercentageFieldOfficerNotAssigned,
    },
    stateWise,
  };
};

const getPmjvkLegacyDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } =
    await getLegacyCteSqlAndReplacements(filters);

  const query = `
    ${cte}
    SELECT
      disc_name AS "districtName",
      SUM(LEAST(
        COALESCE(geotagged, 0),
        GREATEST(number_of_units - unit_dropped, 0)
      ))::int AS "geoTagged",
      SUM(GREATEST(number_of_units - unit_dropped, 0))::int AS "total",
      SUM(LEAST(
        COALESCE(field_officer_assigned, 0),
        GREATEST(number_of_units - unit_dropped, 0)
      ))::int AS "fieldOfficerAssigned"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
      AND (project_type NOT ILIKE 'IAY' OR project_type IS NULL)
      AND (pq_project_type NOT IN ('Non Civil works- Bicycle/ furniture/ Equipment/ Training', 'HandPump','IAY') OR pq_project_type IS NULL)
    GROUP BY disc_name
  `;

  const rows = await runLegacyQuery(query, replacements);
  const allDistricts = await db.districts.findAll({
    where: { stateId: filters.stateId },
    attributes: ["Id", "name"],
    raw: true,
  });
  const districtMap = new Map();

  for (const row of rows) {
    const rawDistrictName = row.districtName || "Unknown";
    const normalizedDistrictName = rawDistrictName.toUpperCase().trim();
    const resolvedDistrict = allDistricts.find(
      (district) => district.name.toUpperCase().trim() === normalizedDistrictName
    );
    const districtId = resolvedDistrict?.Id || null;
    const districtName = resolvedDistrict?.name || rawDistrictName;
    const key = districtId || `UNKNOWN_${normalizedDistrictName}`;
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const total = parseInt(row.total || 0, 10);
    const fieldOfficerAssigned = parseInt(row.fieldOfficerAssigned || 0, 10);

    if (!districtMap.has(key)) {
      districtMap.set(key, {
        districtId,
        districtName,
        geoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
      });
    }

    const district = districtMap.get(key);
    district.geoTagged += geoTagged;
    district.total += total;
    district.fieldOfficerAssigned += fieldOfficerAssigned;
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;

  const districtWise = Array.from(districtMap.values()).map((district) => {
    const geoTagged = district.geoTagged;
    const total = district.total;
    const nonGeoTagged = Math.max(0, total - geoTagged);
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = district.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;
    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;

    return {
      districtId: district.districtId,
      districtName: district.districtName,
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
      percentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned,
    };
  });

  districtWise.sort((a, b) => {
    if (a.districtName === "Unknown") return 1;
    if (b.districtName === "Unknown") return -1;
    return b.geoTagged - a.geoTagged;
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const totalFieldOfficerNotAssigned = Math.max(0, overallTotal - totalFieldOfficerAssigned);
  const overallPercentageFieldOfficerAssigned = overallTotal > 0 ? Number(((totalFieldOfficerAssigned / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageFieldOfficerNotAssigned = overallTotal > 0 ? Number(((totalFieldOfficerNotAssigned / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
      totalFieldOfficerAssignedUnits: totalFieldOfficerAssigned,
      totalFieldOfficerNotAssigned: totalFieldOfficerNotAssigned,
      percentageFieldOfficerAssigned: overallPercentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned: overallPercentageFieldOfficerNotAssigned,
    },
    districtWise,
  };
};

const getNigraniLegacyStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const { cte, replacements, statusFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      state_name AS "stateName",
      SUM(geotagged) AS "geoTagged",
      SUM(non_geotagged) AS "nonGeoTagged",
      SUM(geotagged + non_geotagged) AS "total",
      SUM(LEAST(
        COALESCE(field_officer_assigned, 0),
        COALESCE(geotagged, 0) + COALESCE(non_geotagged, 0)
      ))::int AS "fieldOfficerAssigned"
    FROM final
    WHERE TRUE ${statusFilterSql}
    GROUP BY state_name
  `;

  console.log("QUERY", query);
  
  const rows = await runLegacyQuery(query, replacements);

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const stateMap = new Map();
  for (const row of rows) {
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const nonGeoTagged = parseInt(row.nonGeoTagged || 0, 10);
    const total = parseInt(row.total || 0, 10);
    const fieldOfficerAssigned = parseInt(row.fieldOfficerAssigned || 0, 10);

    let resolvedStateId = null;
    let resolvedStateName = row.stateName || "Unknown";

    if (row.stateName) {
      const cleanName = row.stateName.toUpperCase().trim();
      if (cleanName === "TAMILNADU") {
        resolvedStateId = '1151d62640264d7';
        resolvedStateName = 'Tamilnadu';
      } else if (cleanName === "TAMIL NADU" || cleanName === "TAMIL NADU ") {
        resolvedStateId = '6e1368129c0f401';
        resolvedStateName = 'TAMIL NADU';
      } else if (cleanName === "ANDAMAN & NICOBAR" || cleanName === "ANDAMAN AND NICOBAR") {
        resolvedStateId = '8079f6757d8c447';
        resolvedStateName = 'Andaman & Nicobar';
      } else if (cleanName === "ANDAMAN AND NICOBAR ISLANDS" || cleanName === "ANDAMAN & NICOBAR ISLANDS") {
        resolvedStateId = '5eeded98f366485';
        resolvedStateName = 'ANDAMAN AND NICOBAR ISLANDS';
      } else if (cleanName === "PONDICHERRY") {
        resolvedStateId = 'a95b9ce48e46472';
        resolvedStateName = 'PONDICHERRY';
      } else if (cleanName === "PUDUCHERRY") {
        resolvedStateId = '5f930ca62e42460';
        resolvedStateName = 'PUDUCHERRY';
      } else if (cleanName === "JAMMU & KASHMIR" || row.stateName.trim() === "Jammu & Kashmir") {
        resolvedStateId = 'ede86b64dafc40a';
        resolvedStateName = 'Jammu & Kashmir';
      } else if (cleanName === "JAMMU AND KASHMIR") {
        resolvedStateId = 'e8ad12c8a0044df';
        resolvedStateName = 'JAMMU AND KASHMIR';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI") {
        resolvedStateId = '19903f086739496';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU") {
        resolvedStateId = '79cfe039e8bb4a0';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU';
      } else if (cleanName === "WEST BENGAL") {
        resolvedStateId = '8f7dfb22a259400';
        resolvedStateName = 'WEST BENGAL';
      } else if (cleanName === "UTTAR PRADESH" || cleanName === "UTTARP.") {
        resolvedStateId = '5871cfd38d464a6';
        resolvedStateName = 'UTTAR PRADESH';
      } else {
        const found = allStates.find(s => s.name.toUpperCase().trim() === cleanName);
        if (found) {
          resolvedStateId = found.Id;
          resolvedStateName = found.name;
        }
      }
    }

    const key = resolvedStateId || ('UNKNOWN_' + resolvedStateName.toUpperCase().trim());
    if (!stateMap.has(key)) {
      stateMap.set(key, {
        stateId: resolvedStateId,
        stateName: resolvedStateName,
        geoTagged: 0,
        nonGeoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
      });
    }

    const acc = stateMap.get(key);
    acc.geoTagged += geoTagged;
    acc.nonGeoTagged += nonGeoTagged;
    acc.total += total;
    acc.fieldOfficerAssigned += fieldOfficerAssigned;
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const geoTagged = acc.geoTagged;
    const nonGeoTagged = acc.nonGeoTagged;
    const total = acc.total;
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = acc.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;

    return {
      stateId: acc.stateId,
      stateName: acc.stateName,
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
      percentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned,
    };
  });

  stateWise.sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return b.geoTagged - a.geoTagged;
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const totalFieldOfficerNotAssigned = Math.max(0, overallTotal - totalFieldOfficerAssigned);
  const overallPercentageFieldOfficerAssigned = overallTotal > 0 ? Number(((totalFieldOfficerAssigned / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageFieldOfficerNotAssigned = overallTotal > 0 ? Number(((totalFieldOfficerNotAssigned / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
      totalFieldOfficerAssignedUnits: totalFieldOfficerAssigned,
      totalFieldOfficerNotAssigned: totalFieldOfficerNotAssigned,
      percentageFieldOfficerAssigned: overallPercentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned: overallPercentageFieldOfficerNotAssigned,
    },
    stateWise,
  };
};

const getNigraniLegacyDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } =
    await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      disc_name AS "districtName",
      SUM(geotagged) AS "geoTagged",
      SUM(non_geotagged) AS "nonGeoTagged",
      SUM(geotagged + non_geotagged) AS "total",
      SUM(LEAST(
        COALESCE(field_officer_assigned, 0),
        COALESCE(geotagged, 0) + COALESCE(non_geotagged, 0)
      ))::int AS "fieldOfficerAssigned"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY disc_name
  `;

  const rows = await runLegacyQuery(query, replacements);

  const allDistricts = await db.districts.findAll({
    where: { stateId: filters.stateId },
    attributes: ["Id", "name"],
    raw: true,
  });

  const districtMap = new Map();
  for (const row of rows) {
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const nonGeoTagged = parseInt(row.nonGeoTagged || 0, 10);
    const total = parseInt(row.total || 0, 10);
    const fieldOfficerAssigned = parseInt(row.fieldOfficerAssigned || 0, 10);

    let resolvedDistrictId = null;
    let resolvedDistrictName = row.districtName || "Unknown";

    if (row.districtName) {
      const cleanName = row.districtName.toUpperCase().trim();
      const found = allDistricts.find(
        (district) => district.name.toUpperCase().trim() === cleanName
      );
      if (found) {
        resolvedDistrictId = found.Id;
        resolvedDistrictName = found.name;
      }
    }

    const key = resolvedDistrictId || `UNKNOWN_${resolvedDistrictName.toUpperCase().trim()}`;
    if (!districtMap.has(key)) {
      districtMap.set(key, {
        districtId: resolvedDistrictId,
        districtName: resolvedDistrictName,
        geoTagged: 0,
        nonGeoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
      });
    }

    const acc = districtMap.get(key);
    acc.geoTagged += geoTagged;
    acc.nonGeoTagged += nonGeoTagged;
    acc.total += total;
    acc.fieldOfficerAssigned += fieldOfficerAssigned;
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;

  const districtWise = Array.from(districtMap.values()).map((acc) => {
    const geoTagged = acc.geoTagged;
    const nonGeoTagged = acc.nonGeoTagged;
    const total = acc.total;
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = acc.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;

    return {
      districtId: acc.districtId,
      districtName: acc.districtName,
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
      percentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned,
    };
  });

  districtWise.sort((a, b) => {
    if (a.districtName === "Unknown") return 1;
    if (b.districtName === "Unknown") return -1;
    return b.geoTagged - a.geoTagged;
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const totalFieldOfficerNotAssigned = Math.max(0, overallTotal - totalFieldOfficerAssigned);
  const overallPercentageFieldOfficerAssigned = overallTotal > 0 ? Number(((totalFieldOfficerAssigned / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageFieldOfficerNotAssigned = overallTotal > 0 ? Number(((totalFieldOfficerNotAssigned / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
      totalFieldOfficerAssignedUnits: totalFieldOfficerAssigned,
      totalFieldOfficerNotAssigned: totalFieldOfficerNotAssigned,
      percentageFieldOfficerAssigned: overallPercentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned: overallPercentageFieldOfficerNotAssigned,
    },
    districtWise,
  };
};

const getPmjvkLegacyYearwiseUcStatus = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      year_approval AS "year",
      SUM(number_of_units) AS "sanctioned",
      SUM(unit_dropped) AS "dropped",
      SUM(number_of_units - unit_dropped) AS "net",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete' AND work_in_progress_units > 0
          THEN work_in_progress_units
          ELSE 0
        END
      ) AS "wip",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete'
            AND units_completed = 0
            AND work_in_progress_units = 0
          THEN units_not_started
          ELSE 0
        END
      ) AS "notStarted",
      SUM(
        CASE
          WHEN project_physical_status = 'Not Complete'
            AND units_completed = 0
            AND work_in_progress_units = 0
          THEN units_to_be_dropped_active
          ELSE 0
        END
      ) AS "tbd",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY year_approval
    ORDER BY year_approval ASC
  `;

  const results = await runLegacyQuery(query, replacements);

  const yearWise = results.map((row) => {
    const sanctioned = Number(row.sanctioned || 0);
    const dropped = Number(row.dropped || 0);
    const net = Number(row.net || 0);
    const wip = Number(row.wip || 0);
    const notStarted = Number(row.notStarted || 0);
    const tbd = Number(row.tbd || 0);
    const completed = Math.max(0, net - wip - notStarted - tbd);

    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);

    const totalCentralUcPending = Number(Math.max(0, totalCentralSupport - totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, totalStateSupport - totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const state_share_utilization_percentage = totalStateSupport > 0
      ? Number(((totalStateUcReceived / totalStateSupport) * 100).toFixed(2))
      : 0;
    const overall_uc_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const pendingUcCr = Number((totalCentralUcPending / 100).toFixed(2));

    return {
      year: row.year || "Unknown",
      sanctioned,
      dropped,
      net,
      completed,
      wip,
      notStarted,
      tbd,
      totalProjectCost: Number(row.totalProjectCost || 0),
      totalCentralSupport,
      totalStateSupport,
      totalCentralUcReceived,
      totalStateUcReceived,
      totalCentralUcPending,
      totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      overall_uc_percentage,
      pendingUcCr,
    };
  });

  const overall = yearWise.reduce(
    (acc, row) => {
      acc.sanctioned += row.sanctioned;
      acc.dropped += row.dropped;
      acc.net += row.net;
      acc.completed += row.completed;
      acc.wip += row.wip;
      acc.notStarted += row.notStarted;
      acc.tbd += row.tbd;
      acc.totalProjectCost = Number((acc.totalProjectCost + row.totalProjectCost).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + row.totalCentralSupport).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + row.totalStateSupport).toFixed(2));
      acc.totalCentralUcReceived = Number((acc.totalCentralUcReceived + row.totalCentralUcReceived).toFixed(2));
      acc.totalStateUcReceived = Number((acc.totalStateUcReceived + row.totalStateUcReceived).toFixed(2));
      return acc;
    },
    {
      sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0,
      notStarted: 0, tbd: 0, totalProjectCost: 0,
      totalCentralSupport: 0, totalStateSupport: 0,
      totalCentralUcReceived: 0, totalStateUcReceived: 0,
    }
  );

  overall.totalCentralUcPending = Number(Math.max(0, overall.totalCentralSupport - overall.totalCentralUcReceived).toFixed(2));
  overall.totalStateUcPending = Number(Math.max(0, overall.totalStateSupport - overall.totalStateUcReceived).toFixed(2));
  overall.pendingUcCr = Number((overall.totalCentralUcPending / 100).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0
    ? Number(((overall.totalStateUcReceived / overall.totalStateSupport) * 100).toFixed(2))
    : 0;
  overall.overall_uc_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;

  // Fetch UC under evaluation by ministry (msdp_uc_certificate status=3, central_share/1000 = Cr)
  try {
    const underEvalQuery = `
      SELECT (COALESCE(SUM(cert.central_share), 0) / 1000.0)::numeric(15,3) AS under_eval_cr
      FROM msdp_uc_certificate cert
      INNER JOIN pmjvk_uc_legacy ul ON ul.id = cert.pmjvk_uc_legacy_id
      WHERE (cert.is_deleted = 0 OR cert.is_deleted IS NULL)
        AND ul.is_deleted = 0
        AND ul.ref_status_id = 1
        AND cert.status = 3
        ${filters.yearUpTo ? `AND ul.year_approval <= :yearUpTo` : ""}
        ${filters.yearFrom ? `AND ul.year_approval >= :yearFrom` : ""}
        ${replacements.filterStateNames ? `AND LOWER(ul.state_name) IN (:filterStateNames)` : ""}
    `;
    const underEvalReplacements = { ...replacements };
    if (filters.yearUpTo) underEvalReplacements.yearUpTo = filters.yearUpTo;
    if (filters.yearFrom) underEvalReplacements.yearFrom = filters.yearFrom;
    const underEvalRows = await runLegacyQuery(underEvalQuery, underEvalReplacements);
    overall.ucUnderEvalCr = Number(underEvalRows[0]?.under_eval_cr || 0);
  } catch (_) {
    overall.ucUnderEvalCr = 0;
  }

  // Fetch pending UC: MSDP-only (year <= 2017-18) nationally; all years when a state filter is active
  // because some states (e.g. Tamil Nadu) have no MSDP era projects and only have PMJVK data.
  if (!filters.yearUpTo) {
    try {
      const hasStateFilter = !!replacements.filterStateNames;
      const msdpPendingQuery = `
        WITH cert_agg AS (
          SELECT p."legacyId" AS legacy_id,
                 COALESCE(pfd."totalCentralUcReceived", 0) AS uc_received
          FROM "projectFinancialDetails" pfd
          INNER JOIN projects p ON p."Id" = pfd."projectId"
          WHERE p."legacyId" IS NOT NULL
        )
        SELECT
          (SUM(ucl.central_share - COALESCE(ca.uc_received, 0)) / 100.0)::numeric(15,2) AS msdp_pending_cr
        FROM pmjvk_uc_legacy ucl
        LEFT JOIN cert_agg ca ON ca.legacy_id = ucl.id
        WHERE ucl.is_deleted = 0 AND ucl.ref_status_id = 1
          ${!hasStateFilter ? `AND ucl.year_approval <= '2017-18'` : ""}
          ${hasStateFilter ? `AND LOWER(ucl.state_name) IN (:filterStateNames)` : ""}
      `;
      const msdpPendingRows = await runLegacyQuery(msdpPendingQuery, { ...replacements });
      overall.msdpPendingUcCr = Number(msdpPendingRows[0]?.msdp_pending_cr || 0);
    } catch (_) {
      overall.msdpPendingUcCr = null;
    }
  }

  return { overall, yearWise };
};
const getNigraniLegacyYearwiseUcStatus = async (filters = {}) => {
  const { cte, replacements, statusFilterSql } = await getNigraniLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      year_approval AS "year",
      SUM(number_of_units) AS "sanctioned",
      SUM(unit_dropped) AS "dropped",
      SUM(total_nigrani_units) AS "totalProjects",
SUM(completed_nigrani_units) AS "completedProjects",
SUM(wip_nigrani_units) AS "wipProjects",
SUM(not_started_nigrani_units) AS "notStartedProjects",
      SUM(units_to_be_dropped) AS "tbd",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived"
    FROM final
    WHERE TRUE ${statusFilterSql}
    GROUP BY year_approval
    ORDER BY year_approval ASC
  `;

  const results = await runLegacyQuery(query, replacements);

  const yearWise = results.map((row) => {
    const sanctioned = Number(row.sanctioned || 0);
    const dropped = Number(row.dropped || 0);
    const net = Number(row.net || 0);
    const completed = Number(row.completed || 0);
    const wip = Number(row.wip || 0);
    const notStarted = Number(row.notStarted || 0);
    const tbd = Number(row.tbd || 0);

    const totalCentralSupport = Number(row.totalCentralSupport || 0);
    const totalStateSupport = Number(row.totalStateSupport || 0);
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0);
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0);

    const totalCentralUcPending = Number(Math.max(0, totalCentralSupport - totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, totalStateSupport - totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const state_share_utilization_percentage = totalStateSupport > 0
      ? Number(((totalStateUcReceived / totalStateSupport) * 100).toFixed(2))
      : 0;
    const overall_uc_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const pendingUcCr = Number((totalCentralUcPending / 100).toFixed(2));

    return {
      year: row.year || "Unknown",
      sanctioned,
      dropped,
      net,
      completed,
      wip,
      notStarted,
      tbd,
      totalProjectCost: Number(row.totalProjectCost || 0),
      totalCentralSupport,
      totalStateSupport,
      totalCentralUcReceived,
      totalStateUcReceived,
      totalCentralUcPending,
      totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      overall_uc_percentage,
      pendingUcCr,
    };
  });

  const overall = yearWise.reduce(
    (acc, row) => {
      acc.sanctioned += row.sanctioned;
      acc.dropped += row.dropped;
      acc.net += row.net;
      acc.completed += row.completed;
      acc.wip += row.wip;
      acc.notStarted += row.notStarted;
      acc.tbd += row.tbd;
      acc.totalProjectCost = Number((acc.totalProjectCost + row.totalProjectCost).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + row.totalCentralSupport).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + row.totalStateSupport).toFixed(2));
      acc.totalCentralUcReceived = Number((acc.totalCentralUcReceived + row.totalCentralUcReceived).toFixed(2));
      acc.totalStateUcReceived = Number((acc.totalStateUcReceived + row.totalStateUcReceived).toFixed(2));
      return acc;
    },
    {
      sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0,
      notStarted: 0, tbd: 0, totalProjectCost: 0,
      totalCentralSupport: 0, totalStateSupport: 0,
      totalCentralUcReceived: 0, totalStateUcReceived: 0,
    }
  );

  overall.totalCentralUcPending = Number(Math.max(0, overall.totalCentralSupport - overall.totalCentralUcReceived).toFixed(2));
  overall.totalStateUcPending = Number(Math.max(0, overall.totalStateSupport - overall.totalStateUcReceived).toFixed(2));
  overall.pendingUcCr = Number((overall.totalCentralUcPending / 100).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0
    ? Number(((overall.totalStateUcReceived / overall.totalStateSupport) * 100).toFixed(2))
    : 0;
  overall.overall_uc_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;

  return { overall, yearWise };
};
const getPmjvkLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = (page - 1) * size;
  const amountFilter = resolveMinProjectCostLakhsFilter(filters);
  const minProjectCostLakhs = amountFilter ?? 20;
  const projectCostCondition = `COALESCE(ucl.total_cost, 0) >= :minProjectCostLakhs`;

  const { whereConditions, replacements } = await buildLegacyRawFilters(filters);
  const uclWhereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  const statusFilterSql = getLegacyStatusCondition(filters.status);

  const filterQuery = `
    ${buildLegacyCteSql(uclWhereClause)}
    SELECT legacy_id FROM final WHERE TRUE ${statusFilterSql}
  `;

  const countQuery = `
    SELECT COUNT(pud."Id")::int AS "total"
    FROM "projectUnitDetails" pud
    INNER JOIN pmjvk_uc_legacy ucl ON ucl.id = pud."pmjvkUcLegacyId"
    WHERE COALESCE(pud."isDeleted", 0) = 0
      AND pud."pmjvkUcLegacyId" IN (${filterQuery})
      -- Filter 1: excludeIay
      AND EXISTS (
        SELECT 1 FROM projects p_excl
        WHERE p_excl."Id" = pud."projectId"
          AND (p_excl."msdpItemsName" NOT ILIKE 'IAY' OR p_excl."msdpItemsName" IS NULL)
          AND (p_excl."refSubItemsName" NOT ILIKE 'IAY' OR p_excl."refSubItemsName" IS NULL)
          -- Filter 2: excludePqProjectTypes
          AND (
            p_excl."pqProjectTypeId" IS NULL
            OR p_excl."pqProjectTypeId" NOT IN (
              SELECT "Id" FROM "pqProjectTypes"
              WHERE label IN ('Drinking Water', 'HandPump', 'Sanitation Projects')
            )
          )
          -- Filter 3: excludeCybergram
          AND (p_excl."refSubItemsName" NOT ILIKE 'Cybergram' OR p_excl."refSubItemsName" IS NULL)
      )
      -- Filter 4: excludeProjectsWithCostLessThan20Lakh
      AND ${projectCostCondition}
  `;

  const listQuery = `
    SELECT
      pud."Id",
      pud."unitId",
      pud."unitCode",
      pud."titleOrProjectName",
      pud."lat",
      pud."lng",
      pud."pincode",
      pud."departmentName",
      pud."proposingDeptName",
      pud."organization",
      pud."nameOfTheExecutingDepartment",
      pud."address",
      pud."completeAddress",
      pud."projectDurationMonths",
      pud."projectDuration",
      b_join."name" AS "unitBlockName",
      d_join."name" AS "unitDistrictName",
      s_join."name" AS "unitStateName",
      true AS "isGeoTagged",
      COALESCE(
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
            AND att."entityType" IN ('PROJECT_UNIT', 'PROJECT_UNIT_IMAGE')
        ),
        '[]'::json
      ) AS "attachments",
      ucl.project_id AS "projectId",
      ucl.project_name AS "projectName",
      ucl.block_town_name AS "projectBlockName",
      ucl.district_name AS "projectDistrictName",
      ucl.state_name AS "projectStateName",
      ucl.total_cost AS "totalProjectCost"
    FROM "projectUnitDetails" pud
    INNER JOIN pmjvk_uc_legacy ucl ON ucl.id = pud."pmjvkUcLegacyId"
    LEFT JOIN blocks b_join ON b_join."Id" = pud."blockId"
    LEFT JOIN districts d_join ON d_join."Id" = pud."districtId"
    LEFT JOIN states s_join ON s_join."Id" = pud."stateId"
    WHERE COALESCE(pud."isDeleted", 0) = 0
      AND pud."pmjvkUcLegacyId" IN (${filterQuery})
      -- Filter 1: excludeIay
      AND EXISTS (
        SELECT 1 FROM projects p_excl
        WHERE p_excl."Id" = pud."projectId"
          AND (p_excl."msdpItemsName" NOT ILIKE 'IAY' OR p_excl."msdpItemsName" IS NULL)
          AND (p_excl."refSubItemsName" NOT ILIKE 'IAY' OR p_excl."refSubItemsName" IS NULL)
          -- Filter 2: excludePqProjectTypes
          AND (
            p_excl."pqProjectTypeId" IS NULL
            OR p_excl."pqProjectTypeId" NOT IN (
              SELECT "Id" FROM "pqProjectTypes"
              WHERE label IN ('Drinking Water', 'HandPump', 'Sanitation Projects')
            )
          )
          -- Filter 3: excludeCybergram
          AND (p_excl."refSubItemsName" NOT ILIKE 'Cybergram' OR p_excl."refSubItemsName" IS NULL)
      )
      -- Filter 4: excludeProjectsWithCostLessThan20Lakh
      AND ${projectCostCondition}
    ORDER BY pud."createdAt" DESC
    LIMIT :limit OFFSET :offset
  `;

  const baseReplacements = { ...replacements, minProjectCostLakhs };
  const queryReplacements = { ...baseReplacements, limit: size, offset };

  const [countRows, listResults] = await Promise.all([
    db.sequelize.query(countQuery, {
      replacements: baseReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(listQuery, {
      replacements: queryReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  const total = Number(countRows[0]?.total || 0);

  const mappedList = (listResults || []).map((row) => ({
    Id: row.Id,
    unitId: row.unitId || row.unitCode || null,
    titleOrProjectName: row.titleOrProjectName,
    lat: row.lat != null ? Number(row.lat) : null,
    lng: row.lng != null ? Number(row.lng) : null,
    pincode: row.pincode != null ? Number(row.pincode) : null,
    block: row.unitBlockName ? { name: row.unitBlockName } : null,
    district: row.unitDistrictName ? { name: row.unitDistrictName } : null,
    state: row.unitStateName ? { name: row.unitStateName } : null,
    unitBlockName: row.unitBlockName ?? null,
    unitDistrictName: row.unitDistrictName ?? null,
    unitStateName: row.unitStateName ?? null,
    isGeoTagged: Boolean(row.isGeoTagged),
    departmentName: row.departmentName || row.organization || row.nameOfTheExecutingDepartment || null,
    address: row.address || row.completeAddress || null,
    projectDurationMonths: row.projectDurationMonths != null ? Number(row.projectDurationMonths) : null,
    attachments: parseAttachmentsFromRow(row.attachments),
    project: {
      projectId: row.projectId,
      projectName: row.projectName || row.titleOrProjectName || null,
      projectBlockName: row.projectBlockName || row.unitBlockName || null,
      projectDistrictName: row.projectDistrictName,
      projectStateName: row.projectStateName,
      totalProjectCost: Number(row.totalProjectCost || 0),
    },
  }));

  return {
    unitsList: mappedList,
    pagination: {
      total,
      page,
      size,
      totalPages: total > 0 ? Math.ceil(total / size) : 0,
    },
  };
};

const getNigraniLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = (page - 1) * size;

  const { whereConditions, replacements } = await buildNigraniLegacyRawFilters(filters);
  const uclWhereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  const cte = buildNigraniLegacyCteSql(uclWhereClause);
  const statusFilterSql = getNIgraniLegacyStatusCondition(filters.status);

  let geoTaggedCondition = '';
  if(filters?.isGeotagged === 'true') {
    geoTaggedCondition = 'AND (pud."lat" is not null and pud."lng" is not null)'
  }
  if(filters?.isGeotagged === 'false') {
    geoTaggedCondition = 'AND (pud."lat" is null or pud."lng" is null)'
  }

  let fieldOfficerAssignedCondition = '';
  if(filters?.isFieldOfficerAssigned === 'true') {
    fieldOfficerAssignedCondition = `
      AND EXISTS (
        SELECT 1
        FROM "userProjects" up
        JOIN users u
          ON u."Id" = up."userId"
        JOIN roles r
          ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id"
          AND up."isActive" = true
          AND r."name" = 'Field Officer'
      )
    `
  }
  if(filters?.isFieldOfficerAssigned === 'false') {
    fieldOfficerAssignedCondition = `
      AND NOT EXISTS (
        SELECT 1
        FROM "userProjects" up
        JOIN users u
          ON u."Id" = up."userId"
        JOIN roles r
          ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id"
          AND up."isActive" = true
          AND r."name" = 'Field Officer'
      )
    `
  }


  const countQuery = `
    ${cte}
    SELECT count(*) as total
    FROM "projectUnitDetails" pud
    -- LEFT JOIN "fo_agg" fo on fo.project_unit_detail_id = pud."Id"
    INNER JOIN pmjvk_uc_legacy leg
        ON leg.id = pud."pmjvkUcLegacyId"
    INNER JOIN final f
        ON f.project_id = leg.project_id
      AND f.legacy_id = leg.id
    WHERE COALESCE(pud."isDeleted",0) = 0
      AND COALESCE(pud."droppedUnit",0) = 0
      ${geoTaggedCondition}
      ${fieldOfficerAssignedCondition}
      ${statusFilterSql}
  `;


  const listQuery = `
    ${cte}
    SELECT
    pud."Id",
    pud."unitId",
    pud."unitCode",
    pud."titleOrProjectName",
    pud."lat",
    pud."lng",
    pud."pincode",
    pud."departmentName",
    pud."proposingDeptName",
    pud."organization",
    pud."nameOfTheExecutingDepartment",
    pud."address",
    pud."completeAddress",
    pud."projectDurationMonths",
    pud."projectDuration",
    b_join."name" AS "unitBlockName",
    d_join."name" AS "unitDistrictName",
    s_join."name" AS "unitStateName",
    COALESCE(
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
          AND att."entityType" IN ('PROJECT_UNIT', 'PROJECT_UNIT_IMAGE')
      ),
      '[]'::json
    ) AS "attachments",
    leg."project_id" AS "projectId",
    leg.project_name AS "projectName",
    leg.block_town_name AS "projectBlockName",
    leg.district_name AS "projectDistrictName",
    leg.state_name AS "projectStateName",
    leg.total_cost AS "totalProjectCost"
    FROM "projectUnitDetails" pud
    -- LEFT JOIN "fo_agg" fo on fo.project_unit_detail_id = pud."Id"
    LEFT JOIN blocks b_join ON b_join."Id" = pud."blockId"
    LEFT JOIN districts d_join ON d_join."Id" = pud."districtId"
    LEFT JOIN states s_join ON s_join."Id" = pud."stateId"
    INNER JOIN pmjvk_uc_legacy leg
    ON leg.id = pud."pmjvkUcLegacyId"
    INNER JOIN final f
    ON f.project_id = leg.project_id
    AND f.legacy_id = leg.id
    WHERE COALESCE(pud."isDeleted",0) = 0
    AND COALESCE(pud."droppedUnit",0) = 0
    ${geoTaggedCondition}
    ${fieldOfficerAssignedCondition}
    ${statusFilterSql}
    ORDER BY pud."createdAt" DESC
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

  const mappedList = (listResults || []).map((row) => ({
    Id: row.Id,
    unitId: row.unitId || row.unitCode || null,
    titleOrProjectName: row.titleOrProjectName,
    lat: row.lat != null ? Number(row.lat) : null,
    lng: row.lng != null ? Number(row.lng) : null,
    pincode: row.pincode != null ? Number(row.pincode) : null,
    block: row.unitBlockName ? { name: row.unitBlockName } : null,
    district: row.unitDistrictName ? { name: row.unitDistrictName } : null,
    state: row.unitStateName ? { name: row.unitStateName } : null,
    unitBlockName: row.unitBlockName ?? null,
    unitDistrictName: row.unitDistrictName ?? null,
    unitStateName: row.unitStateName ?? null,
    isGeoTagged: Boolean(row.isGeoTagged),
    departmentName: row.departmentName || row.organization || row.nameOfTheExecutingDepartment || null,
    address: row.address || row.completeAddress || null,
    projectDurationMonths: row.projectDurationMonths != null ? Number(row.projectDurationMonths) : null,
    attachments: parseAttachmentsFromRow(row.attachments),
    project: {
      projectId: row.projectId,
      projectName: row.projectName || row.titleOrProjectName || null,
      projectBlockName: row.projectBlockName || row.unitBlockName || null,
      projectDistrictName: row.projectDistrictName,
      projectStateName: row.projectStateName,
      totalProjectCost: Number(row.totalProjectCost || 0),
    },
  }));

  return {
    unitsList: mappedList,
    pagination: {
      total,
      page,
      size,
      totalPages: total > 0 ? Math.ceil(total / size) : 0,
    },
  };
};

const addLegacyYearFilter = (filters, isMsdp) => {
  if (isMsdp === true) return { ...filters, yearUpTo: "2017-18", yearFrom: undefined };
  if (isMsdp === false) return { ...filters, yearFrom: "2018-19", yearUpTo: undefined };
  return filters; // "all" — no year filter
};

const getPmjvkDashboard = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyDashboard(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani === true) {
    return getNigraniLegacyDashboard(filters);
  }
  const { status: statusFilter } = filters;
  const unitCostExpr = getPmjvkUnitCostExpr();
  const aggregateFilterOptions = {
    includeMsdpUcCertificateJoin: false,
    includeUnitGeoJoins: false,
    excludeStatusFilter: true,
    excludeSpecialStatusFilter: true,
  };

  const [majorInitiativeTypeIds, resolvedSpecialStatus, aggregateFilters] =
    await Promise.all([
      getPmjvkMajorInitiativeTypeIdMap(),
      resolveSpecialStatusFilter(filters.specialStatus),
      buildPmjvkDashboardFilters(filters, aggregateFilterOptions),
    ]);

  const {
    filterJoins: aggregateFilterJoins,
    whereClause: aggregateWhereClause,
    replacements: aggregateReplacements,
  } = aggregateFilters;

  const { summaryMatches, statusCountsMatches, specialStatusMatches } =
    buildPmjvkDashboardCaseMatchGroups(filters, resolvedSpecialStatus);

  const mergedReplacements = {
    ...aggregateReplacements,
    bdpTypeId: majorInitiativeTypeIds.BDP ?? null,
    hundredDaysTypeId: majorInitiativeTypeIds["100 Days"] ?? null,
    pmoMonitoredTypeId: majorInitiativeTypeIds["PMO Monitored"] ?? null,
  };
  if (resolvedSpecialStatus?.type === "majorInitiative") {
    mergedReplacements.majorInitiativeTypeId =
      resolvedSpecialStatus.majorInitiativeTypeId;
  }

  const summaryWhenPrefix = getPmjvkCaseWhenPrefix(summaryMatches);
  const statusCountsWhenPrefix = getPmjvkCaseWhenPrefix(statusCountsMatches);
  const specialStatusWhenPrefix = getPmjvkCaseWhenPrefix(specialStatusMatches);
  const completed = getPmjvkCompletedCondition();
  const wip = getPmjvkWipCondition();
  const unitsCompleted = getPmjvkUnitsCompletedExpr();
  const unitsWorkInProgress = getPmjvkUnitsWorkInProgressExpr();

  const mergedSummaryQuery = `
    SELECT
      ${getPmjvkMatchedUnitCountSql(false, { whenConditions: summaryMatches })} AS "totalProjectCount",
      ${getPmjvkMatchedUnitCountSql(false, { whenConditions: summaryMatches })} AS "totalUnits",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: true, whenConditions: summaryMatches })} AS "totalGeoTaggedUnits",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: false, whenConditions: summaryMatches })} AS "totalNonGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN ${summaryWhenPrefix}TRUE THEN ${getPmjvkDroppedUnitsExpr()} ELSE 0 END), 0) AS "totalDroppedUnits",
      SUM(CASE WHEN ${summaryWhenPrefix}${getPmjvkInfraPqProjectTypeCondition()} THEN (1 - COALESCE(pud."droppedUnit", 0)) ELSE 0 END) AS "infraUnits",
      SUM(CASE WHEN ${summaryWhenPrefix}${getPmjvkNonInfraPqProjectTypeCondition()} THEN (1 - COALESCE(pud."droppedUnit", 0)) ELSE 0 END) AS "nonInfraUnits",
      COALESCE(SUM(CASE WHEN ${summaryWhenPrefix}TRUE THEN ${unitCostExpr} ELSE 0 END), 0) AS "totalProjectCostSum",
      COALESCE(SUM(CASE WHEN ${summaryWhenPrefix}${getPmjvkInfraPqProjectTypeCondition()} THEN ${unitCostExpr} ELSE 0 END), 0) AS "totalInfraProjectCostSum",
      COALESCE(SUM(CASE WHEN ${summaryWhenPrefix}${getPmjvkNonInfraPqProjectTypeCondition()} THEN ${unitCostExpr} ELSE 0 END), 0) AS "totalNonInfraProjectCostSum",
      ${getPmjvkUcFinancialSelectSql(summaryMatches)},
      ${getPmjvkMatchedUnitCountSql(false, { whenConditions: statusCountsMatches })} AS "statusCountsTotalProjects",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: true, whenConditions: statusCountsMatches })} AS "statusCountsTotalGeoTaggedUnits",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: false, whenConditions: statusCountsMatches })} AS "statusCountsTotalNonGeoTaggedUnits",
      SUM(CASE WHEN ${statusCountsWhenPrefix}${completed} THEN ${unitsCompleted} ELSE 0 END) AS "completed",
      SUM(CASE WHEN ${statusCountsWhenPrefix}${wip} THEN ${unitsWorkInProgress} ELSE 0 END) AS "wip",
      0 AS "overdue",
      ${getPmjvkMatchedUnitCountSql(false, { whenConditions: specialStatusMatches })} AS "specialStatusTotalProjects",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: true, whenConditions: specialStatusMatches })} AS "specialStatusTotalGeoTaggedUnits",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: false, whenConditions: specialStatusMatches })} AS "specialStatusTotalNonGeoTaggedUnits",
      SUM(
        CASE
          WHEN ${specialStatusWhenPrefix}:bdpTypeId IS NOT NULL
            AND :bdpTypeId = ANY(p."majorInitiativeTypeIds")
          THEN 1
          ELSE 0
        END
      ) AS "bdp",
      SUM(
        CASE
          WHEN ${specialStatusWhenPrefix}:hundredDaysTypeId IS NOT NULL
            AND :hundredDaysTypeId = ANY(p."majorInitiativeTypeIds")
          THEN 1
          ELSE 0
        END
      ) AS "hundredDays",
      SUM(
        CASE
          WHEN ${specialStatusWhenPrefix}:pmoMonitoredTypeId IS NOT NULL
            AND :pmoMonitoredTypeId = ANY(p."majorInitiativeTypeIds")
          THEN 1
          ELSE 0
        END
      ) AS "pmoMonitored",
      SUM(
        CASE
          WHEN ${specialStatusWhenPrefix}COALESCE(pfd."totalProjectCost", 0) > ${PMJVK_GREATER_THAN_150_CR_COST}
          THEN 1
          ELSE 0
        END
      ) AS "greaterThan150Cr"
    ${getPmjvkBaseFromSql()}
    ${aggregateFilterJoins}
    ${getPmjvkPrimaryUnitJoinSql()}
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    ${aggregateWhereClause}
  `;

  const mergedSummaryStartedAt = Date.now();
  const [mergedSummaryRow] = await db.sequelize.query(mergedSummaryQuery, {
    replacements: mergedReplacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });
  console.log(
    `[getPmjvkDashboard] mergedSummary: ${Date.now() - mergedSummaryStartedAt}ms`
  );

  const summary = mergedSummaryRow;
  const statusCountsTotalUnits = Number(mergedSummaryRow?.statusCountsTotalProjects || 0);
  const statusCountsRow = {
    totalProjects: statusCountsTotalUnits,
    totalGeoTaggedUnits: mergedSummaryRow?.statusCountsTotalGeoTaggedUnits,
    totalNonGeoTaggedUnits: mergedSummaryRow?.statusCountsTotalNonGeoTaggedUnits,
    completed: mergedSummaryRow?.completed,
    wip: mergedSummaryRow?.wip,
    overdue: mergedSummaryRow?.overdue,
  };
  const specialStatusTotalUnits = Number(mergedSummaryRow?.specialStatusTotalProjects || 0);
  const specialStatusCountsRow = {
    totalProjects: specialStatusTotalUnits,
    totalGeoTaggedUnits: mergedSummaryRow?.specialStatusTotalGeoTaggedUnits,
    totalNonGeoTaggedUnits:
      mergedSummaryRow?.specialStatusTotalNonGeoTaggedUnits,
    bdp: mergedSummaryRow?.bdp,
    hundredDays: mergedSummaryRow?.hundredDays,
    pmoMonitored: mergedSummaryRow?.pmoMonitored,
    greaterThan150Cr: mergedSummaryRow?.greaterThan150Cr,
  };

  const totalProjectsCount = Number(summary?.totalUnits || 0);
  const totalDroppedUnitsCount = Number(summary?.totalDroppedUnits || 0);
  const totalUnitsCount = Math.max(0, totalProjectsCount - totalDroppedUnitsCount);

  const financialFields = mapPmjvkUcFinancialFields(summary);
  return {
    totalProjects: totalProjectsCount,
    totalUnits: totalUnitsCount,
    totalGeoTaggedUnits: Number(summary?.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(summary?.totalNonGeoTaggedUnits || 0),
    totalDroppedUnits: totalDroppedUnitsCount,
    infraUnits: Number(summary?.infraUnits || 0),
    nonInfraUnits: Number(summary?.nonInfraUnits || 0),
    totalProjectCostSum: Number(summary?.totalProjectCostSum || 0),
    totalInfraProjectCostSum: Number(summary?.totalInfraProjectCostSum || 0),
    totalNonInfraProjectCostSum: Number(summary?.totalNonInfraProjectCostSum || 0),
    ...financialFields,
    total_uc_submitted: financialFields.total_central_uc_submitted,
    total_uc_yet_to_submit: financialFields.total_central_uc_yet_to_submit,
    yet_to_submit: financialFields.total_central_uc_yet_to_submit,
    uc_submitted: financialFields.total_central_uc_submitted,
    uc_pending: financialFields.total_central_uc_pending,
    statusCounts: mapPmjvkStatusCountsRow(statusCountsRow, statusFilter),
    specialStatusCounts: mapPmjvkSpecialStatusCountsRow(specialStatusCountsRow),
  };
};

const mergePmjvkSectorWiseResults = (legacy, modern) => {
  const addNum = (a, b) => Number(((a || 0) + (b || 0)).toFixed(2));
  const sectorMap = new Map();

  const addToSectorMap = (result) => {
    for (const s of result.sectorWiseProgress || []) {
      const key = s.sectorId || "UNKNOWN";
      if (!sectorMap.has(key)) {
        sectorMap.set(key, { ...s,
          totalProjects: 0, totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
          centralSupportSum: 0, totalUnitsCompleted: 0, totalEffectiveUnits: 0,
          totalProjectCost: 0, totalProjectCostForUnits: 0,
          totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
          totalCentralSupport: 0, totalCentralSupportForUnits: 0,
          totalStateSupport: 0, totalStateSupportForUnits: 0,
        });
      }
      const acc = sectorMap.get(key);
      acc.totalProjects = addNum(acc.totalProjects, s.totalProjects);
      acc.totalGeoTaggedUnits = addNum(acc.totalGeoTaggedUnits, s.totalGeoTaggedUnits);
      acc.totalNonGeoTaggedUnits = addNum(acc.totalNonGeoTaggedUnits, s.totalNonGeoTaggedUnits);
      acc.centralSupportSum = addNum(acc.centralSupportSum, s.centralSupportSum);
      acc.totalUnitsCompleted = addNum(acc.totalUnitsCompleted, s.totalUnitsCompleted);
      acc.totalEffectiveUnits = addNum(acc.totalEffectiveUnits, s.totalEffectiveUnits);
      acc.totalProjectCost = addNum(acc.totalProjectCost, s.totalProjectCost);
      acc.totalProjectCostForUnits = addNum(acc.totalProjectCostForUnits, s.totalProjectCostForUnits);
      acc.totalInfraProjectCostSumForUnits = addNum(acc.totalInfraProjectCostSumForUnits, s.totalInfraProjectCostSumForUnits);
      acc.totalNonInfraProjectCostSumForUnits = addNum(acc.totalNonInfraProjectCostSumForUnits, s.totalNonInfraProjectCostSumForUnits);
      acc.totalCentralSupport = addNum(acc.totalCentralSupport, s.totalCentralSupport);
      acc.totalCentralSupportForUnits = addNum(acc.totalCentralSupportForUnits, s.totalCentralSupportForUnits);
      acc.totalStateSupport = addNum(acc.totalStateSupport, s.totalStateSupport);
      acc.totalStateSupportForUnits = addNum(acc.totalStateSupportForUnits, s.totalStateSupportForUnits);
    }
  };

  addToSectorMap(legacy);
  addToSectorMap(modern);

  const allProjectsCount = Array.from(sectorMap.values()).reduce((sum, s) => sum + s.totalProjects, 0);
  const sectorWiseProgress = Array.from(sectorMap.values()).map((acc) => ({
    ...acc,
    totalProjectsPercentage: allProjectsCount > 0 ? (acc.totalProjects / allProjectsCount) * 100 : 0,
    physicalProgressPercent: acc.totalEffectiveUnits > 0 ? (acc.totalUnitsCompleted / acc.totalEffectiveUnits) * 100 : 0,
    financialProgressPercent: acc.totalCentralSupport > 0 ? (acc.centralSupportSum / acc.totalCentralSupport) * 100 : 0,
  })).sort((a, b) => b.totalProjectCost - a.totalProjectCost);

  return { totalProjects: allProjectsCount, sectorWiseProgress };
};

const getPmjvkDashboardSectorWise = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyDashboardSectorWise(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani == true) {
    return getNigraniLegacyDashboardSectorWise(filters);
  }
  const { status: statusFilter } = filters;
  const completedUnitsSumSql = getPmjvkCompletedUnitsSumSql("pud", {
    statusFilter,
  });
  const totalProjectCostDedup = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."totalProjectCost", 0)::numeric`
  );
  const centralSupportDedup = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."centralSupport", 0)::numeric`
  );
  const stateSupportDedup = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."stateSupport", 0)::numeric`
  );
  const centralUcDedup = getPmjvkProjectFinancialDedupExpr(
    `COALESCE(pfd."totalCentralUcReceived", 0)::numeric`
  );
  const sectorFilterOptions = {
    includeMsdpUcCertificateJoin: false,
    includeUnitGeoJoins: false,
  };

  const { whereClause, replacements, financialJoin, filterJoins } =
    await buildPmjvkDashboardFilters(filters, sectorFilterOptions);

  const totalCountQuery = `
    SELECT ${getPmjvkMatchedUnitCountSql()} AS "totalProjectCount"
    ${getPmjvkBaseFromSql()}
    ${filterJoins}
    ${getPmjvkPrimaryUnitJoinSql()}
    ${financialJoin}
    ${whereClause}
  `;

  let sectorQuery = `
    SELECT 
      s."Id" AS "sectorId",
      s."name" AS "sectorName",
      ${getPmjvkMatchedUnitCountSql()} AS "totalProjects",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: true })} AS "totalGeoTaggedUnits",
      ${getPmjvkMatchedUnitCountSql(false, { geoTagged: false })} AS "totalNonGeoTaggedUnits",
      COALESCE(SUM(${totalProjectCostDedup}), 0) AS "totalProjectCost",
      ${getPmjvkUnitFinancialSelectSql()},
      COALESCE(SUM(${centralSupportDedup}), 0) AS "totalCentralSupport",
      COALESCE(SUM(${stateSupportDedup}), 0) AS "totalStateSupport",
      COALESCE(SUM(${centralSupportDedup}), 0) AS "centralSupportSum",
      COALESCE(SUM(${centralUcDedup}), 0) AS "totalCentralUcReceivedSum",
      ${completedUnitsSumSql} AS "totalUnitsCompleted",
      ${getPmjvkMatchedUnitCountSql()} AS "totalEffectiveUnits",
      CASE
        WHEN COALESCE(SUM(${centralSupportDedup}), 0) > 0
        THEN (COALESCE(SUM(${centralUcDedup}), 0) / COALESCE(SUM(${centralSupportDedup}), 0)) * 100
        ELSE 0
      END AS "financialProgressPercent"
    FROM sectors s
    INNER JOIN projects p ON p."sectorId" = s."Id"
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    ${getPmjvkPqProjectTypeJoinSql("p")}
    ${getPmjvkPrimaryUnitJoinSql()}
    ${getPmjvkMsdpUcCertificateJoinSql("p")}
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    ${whereClause}
    GROUP BY s."Id", s."name"
  `;

  const [totalCountRows, sectorResults] = await Promise.all([
    db.sequelize.query(totalCountQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
    db.sequelize.query(sectorQuery, {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
    }),
  ]);

  const allProjectsCount = Number(totalCountRows[0]?.totalProjectCount || 0);

  return {
    totalProjects: allProjectsCount,
    sectorWiseProgress: mapPmjvkSectorWiseProgress(
      sectorResults,
      allProjectsCount
    ),
  };
};

const getPmjvkDashboardProjectUnitsPaginated = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  const amountFilter = resolveMinProjectCostLakhsFilter(filters);
  const minProjectCostLakhs = amountFilter ?? 20;
  const projectCostCondition = `COALESCE(pfd."totalProjectCost", 0) >= :minProjectCostLakhs`;
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyDashboardProjectUnitsPaginated(
      addLegacyYearFilter(filters, isMsdp)
    );
  }
  if (isNigrani === true) {
    console.log("Nigrani---------------")
    return getNigraniLegacyDashboardProjectUnitsPaginated(filters);
  }
  const { filterJoins, whereClause, replacements, financialJoin } =
    await buildPmjvkDashboardFilters(filters, {
      includeMsdpUcCertificateJoin: false,
    });

  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = (page - 1) * size;
  const projectFinancialJoin = getPmjvkProjectFinancialJoinSql(financialJoin);

  const countQuery = `
    SELECT COUNT(pud."Id")::int AS "total"
    ${getPmjvkBaseFromSql()}
    ${filterJoins}
    ${projectFinancialJoin}
    ${whereClause}
    -- Filter 1: excludeIay
    AND (p."msdpItemsName" NOT ILIKE 'IAY' OR p."msdpItemsName" IS NULL)
    AND (p."refSubItemsName" NOT ILIKE 'IAY' OR p."refSubItemsName" IS NULL)
    -- Filter 2: excludePqProjectTypes
    AND (
      p."pqProjectTypeId" IS NULL
      OR p."pqProjectTypeId" NOT IN (
        SELECT "Id" FROM "pqProjectTypes"
        WHERE label IN ('Drinking Water', 'HandPump', 'Sanitation Projects')
      )
    )
    -- Filter 3: excludeCybergram
    AND (p."refSubItemsName" NOT ILIKE 'Cybergram' OR p."refSubItemsName" IS NULL)
    -- Filter 4: excludeProjectsWithCostLessThan20Lakh
    AND ${projectCostCondition}
  `;

  const listQuery = `
    SELECT
      pud."Id",
      pud."unitId",
      pud."unitCode",
      pud."titleOrProjectName",
      pud."lat",
      pud."lng",
      pud."pincode",
      pud."departmentName",
      pud."proposingDeptName",
      pud."organization",
      pud."nameOfTheExecutingDepartment",
      pud."address",
      pud."completeAddress",
      pud."projectDurationMonths",
      pud."projectDuration",

      CASE
        WHEN pud."blockId" IS NOT NULL AND b_join."Id" IS NOT NULL
        THEN json_build_object('Id', b_join."Id", 'name', b_join."name")
        ELSE NULL
      END AS "block",

      CASE
        WHEN pud."districtId" IS NOT NULL AND d_join."Id" IS NOT NULL
        THEN json_build_object('Id', d_join."Id", 'name', d_join."name")
        ELSE NULL
      END AS "district",

      CASE
        WHEN pud."stateId" IS NOT NULL AND s_join."Id" IS NOT NULL
        THEN json_build_object('Id', s_join."Id", 'name', s_join."name")
        ELSE NULL
      END AS "state",

      b_join."name" AS "unitBlockName",
      d_join."name" AS "unitDistrictName",
      s_join."name" AS "unitStateName",
      (pud."lat" IS NOT NULL AND pud."lng" IS NOT NULL) AS "isGeoTagged",

      COALESCE(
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
            AND att."entityType" IN ('PROJECT_UNIT', 'PROJECT_UNIT_IMAGE')
        ),
        '[]'::json
      ) AS "attachments",

      p."Id" AS "projectId",
      p."projectName",
      p_block."name" AS "projectBlockName",
      p_district."name" AS "projectDistrictName",
      p_state."name" AS "projectStateName",
      pfd."totalProjectCost"

    ${getPmjvkBaseFromSql()}
    ${filterJoins}
    ${projectFinancialJoin}

    LEFT JOIN blocks p_block
      ON p_block."Id" = p."blockId"

    LEFT JOIN districts p_district
      ON p_district."Id" = p."districtId"

    LEFT JOIN states p_state
      ON p_state."Id" = p."stateId"

    ${whereClause}

    -- Filter 1: excludeIay
    AND (p."msdpItemsName" NOT ILIKE 'IAY' OR p."msdpItemsName" IS NULL)
    AND (p."refSubItemsName" NOT ILIKE 'IAY' OR p."refSubItemsName" IS NULL)
    -- Filter 2: excludePqProjectTypes
    AND (
      p."pqProjectTypeId" IS NULL
      OR p."pqProjectTypeId" NOT IN (
        SELECT "Id" FROM "pqProjectTypes"
        WHERE label IN ('Drinking Water', 'HandPump', 'Sanitation Projects')
      )
    )
    -- Filter 3: excludeCybergram
    AND (p."refSubItemsName" NOT ILIKE 'Cybergram' OR p."refSubItemsName" IS NULL)
    -- Filter 4: excludeProjectsWithCostLessThan20Lakh
    AND ${projectCostCondition}

    ORDER BY pud."createdAt" DESC

    LIMIT :limit OFFSET :offset
  `;

  const baseReplacements = { ...replacements, minProjectCostLakhs };
  const queryReplacements = { ...baseReplacements, limit: size, offset };

  const [countRows, listResults] = await Promise.all([
    db.sequelize.query(countQuery, {
      replacements: baseReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
      
    }),
    db.sequelize.query(listQuery, {
      replacements: queryReplacements,
      type: db.Sequelize.QueryTypes.SELECT,
      
    }),
  ]);

  const total = Number(countRows[0]?.total || 0);

  return {
    unitsList: (listResults || []).map(mapPmjvkUnitListItem),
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

const buildPmjvkLegacyActiveFilters = async (filters = {}, projectAlias = "p") => {
  const { stateId, districtId, year, status, aspirationalBlock, specialStatus, greaterThan150Cr } = filters;
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const whereConditions = [];
  const replacements = {};

  whereConditions.push(`${projectAlias}."refStatusId" = ${await getPmjvkApprovedRefStatusId()}`);
  whereConditions.push(`COALESCE(${projectAlias}."isDeleted", 0) = 0`);

  if (stateId) {
    whereConditions.push(`${projectAlias}."stateId" = :stateId`);
    replacements.stateId = stateId;
  }
  if (districtId) {
    whereConditions.push(`${projectAlias}."districtId" = :districtId`);
    replacements.districtId = districtId;
  }
  if (isMsdp !== null && isMsdp !== "all") {
    whereConditions.push(getMsdpCondition(isMsdp, projectAlias));
  }
  if (year && year !== "All") {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM "financialYears" fy_year
      WHERE fy_year."Id" = ${projectAlias}."yearApproval"
        AND fy_year."startYear" = :filterYear
    )`);
    replacements.filterYear = parseInt(String(year), 10);
  }
  if (status && status !== "All") {
    if (status === "Completed") {
      whereConditions.push(`${projectAlias}."unitsCompleted" > 0`);
    } else if (status === "WIP") {
      whereConditions.push(`${projectAlias}."workInProgressUnits" > 0`);
    } else if (status === "Not Started") {
      whereConditions.push(`${projectAlias}."unitsNotStarted" > 0`);
    }
  }
  if (aspirationalBlock === "true") {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM blocks b_asp
      WHERE b_asp."Id" = ${projectAlias}."blockId"
        AND b_asp."isAspirationalBlock" = true
    )`);
  }

  const resolvedSpecialStatus = await resolveSpecialStatusFilter(specialStatus);
  if (resolvedSpecialStatus?.type === "greaterThan150Cr") {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM "projectFinancialDetails" pfd_cost
      WHERE pfd_cost."projectId" = ${projectAlias}."Id"
        AND pfd_cost."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
    )`);
  } else if (resolvedSpecialStatus?.type === "majorInitiative") {
    whereConditions.push(`${projectAlias}."majorInitiativeTypeIds" IS NOT NULL`);
    whereConditions.push(`:majorInitiativeTypeId = ANY(${projectAlias}."majorInitiativeTypeIds")`);
    replacements.majorInitiativeTypeId = resolvedSpecialStatus.majorInitiativeTypeId;
  } else if (parseGreaterThan150Cr(greaterThan150Cr)) {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM "projectFinancialDetails" pfd_cost
      WHERE pfd_cost."projectId" = ${projectAlias}."Id"
        AND pfd_cost."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
    )`);
  }

  const whereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  return { whereClause, replacements, conditions: whereConditions };
};
// const buildNigraniLegacyActiveFilters = async (filters = {}, projectAlias = "p") => {
//   const { stateId, districtId, year, status, aspirationalBlock, specialStatus, greaterThan150Cr } = filters;
//   const isMsdp = parseIsMsdp(filters.isMsdp);
//   const isNigrani = parseIsNigrani(filters.isNigrani``);
//   const whereConditions = [];
//   const replacements = {};

//   whereConditions.push(`${projectAlias}."refStatusId" = 1`);
//   whereConditions.push(`COALESCE(${projectAlias}."isDeleted", 0) = 0`);

//   if (stateId) {
//     whereConditions.push(`${projectAlias}."stateId" = :stateId`);
//     replacements.stateId = stateId;
//   }
//   if (districtId) {
//     whereConditions.push(`${projectAlias}."districtId" = :districtId`);
//     replacements.districtId = districtId;
//   }
//   // if (isNigrani !== null) {
//   //   whereConditions.push(getMsdpCondition(isNigrani, projectAlias));
//   // }
//   if (year && year !== "All") {
//     whereConditions.push(`EXISTS (
//       SELECT 1 FROM "financialYears" fy_year
//       WHERE fy_year."Id" = ${projectAlias}."yearApproval"
//         AND fy_year."startYear" = :filterYear
//     )`);
//     replacements.filterYear = parseInt(String(year), 10);
//   }
//   if (status && status !== "All") {
//     if (status === "Completed") {
//       whereConditions.push(`${projectAlias}."unitsCompleted" > 0`);
//     } else if (status === "WIP") {
//       whereConditions.push(`${projectAlias}."workInProgressUnits" > 0`);
//     } else if (status === "Not Started") {
//       whereConditions.push(`${projectAlias}."unitsNotStarted" > 0`);
//     }
//   }
//   if (aspirationalBlock === "true") {
//     whereConditions.push(`EXISTS (
//       SELECT 1 FROM blocks b_asp
//       WHERE b_asp."Id" = ${projectAlias}."blockId"
//         AND b_asp."isAspirationalBlock" = true
//     )`);
//   }

//   const resolvedSpecialStatus = await resolveSpecialStatusFilter(specialStatus);
//   if (resolvedSpecialStatus?.type === "greaterThan150Cr") {
//     whereConditions.push(`EXISTS (
//       SELECT 1 FROM "projectFinancialDetails" pfd_cost
//       WHERE pfd_cost."projectId" = ${projectAlias}."Id"
//         AND pfd_cost."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
//     )`);
//   } else if (resolvedSpecialStatus?.type === "majorInitiative") {
//     whereConditions.push(`${projectAlias}."majorInitiativeTypeIds" IS NOT NULL`);
//     whereConditions.push(`:majorInitiativeTypeId = ANY(${projectAlias}."majorInitiativeTypeIds")`);
//     replacements.majorInitiativeTypeId = resolvedSpecialStatus.majorInitiativeTypeId;
//   } else if (parseGreaterThan150Cr(greaterThan150Cr)) {
//     whereConditions.push(`EXISTS (
//       SELECT 1 FROM "projectFinancialDetails" pfd_cost
//       WHERE pfd_cost."projectId" = ${projectAlias}."Id"
//         AND pfd_cost."totalProjectCost" > ${PMJVK_GREATER_THAN_150_CR_COST}
//     )`);
//   }

//   const whereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
//   return { whereClause, replacements, conditions: whereConditions };
// };

const getPmjvkDashboardHeaderData = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyDashboardHeaderData(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani === true) {
    return getNigraniLegacyDashboardHeaderData(filters);
  }
  const { status: statusFilter } = filters;
  const { whereClause, replacements } = await buildPmjvkLegacyActiveFilters(filters, "p");

  const blockQuery = `
    SELECT COUNT(DISTINCT b."Id") AS "count"
    FROM blocks b
    WHERE b."isAspirationalBlock" = true
      AND EXISTS (
        SELECT 1
        FROM projects p
        ${whereClause}
          AND p."blockId" = b."Id"
      )
  `;

  const projectQuery = `
    SELECT 
      SUM(p."nUnits" - COALESCE(p."unitDropped", 0)) AS "totalProjects",
      COALESCE(SUM(pud_geo.geotagged), 0) AS "totalGeoTaggedUnits",
      COALESCE(SUM(pud_geo.non_geotagged), 0) AS "totalNonGeoTaggedUnits",
      SUM(p."unitsCompleted") AS "numberOfCompletedProjects",
      SUM(p."likelyNumberOfBeneficaries") AS "totalBeneficiaries"
    FROM projects p
    LEFT JOIN (
      SELECT 
        "projectId",
        SUM(CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN 1 ELSE 0 END) AS geotagged,
        SUM(CASE WHEN lat IS NULL OR lng IS NULL THEN 1 ELSE 0 END) AS non_geotagged
      FROM "projectUnitDetails"
      WHERE COALESCE("isDeleted", 0) != 1
      GROUP BY "projectId"
    ) pud_geo ON pud_geo."projectId" = p."Id"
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

  const headerCounts = normalizePmjvkStatusCountsForFilter(
    {
      totalProjects: parseInt(projectResult[0]?.totalProjects || 0, 10),
      completedProjects: parseInt(
        projectResult[0]?.numberOfCompletedProjects || 0,
        10
      ),
      wipProjects: 0,
      notStartedProjects: 0,
      overdueProjects: 0,
    },
    statusFilter
  );

  return {
    numberOfAspirationalBlocks: parseInt(blockResult[0]?.count || 0, 10),
    numberOfCompletedProjects: headerCounts.completedProjects,
    totalProjects: headerCounts.totalProjects,
    totalGeoTaggedUnits: Number(projectResult[0]?.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(projectResult[0]?.totalNonGeoTaggedUnits || 0),
    totalBeneficiaries: Number(projectResult[0]?.totalBeneficiaries || 0),
  };
};

const mergeStatewiseResults = (legacy, modern) => {
  const addNum = (a, b) => Number(((a || 0) + (b || 0)).toFixed(2));
  const stateMap = new Map();

  const addToMap = (result) => {
    for (const s of result.stateWise || []) {
      const key = s.stateId || ("UNKNOWN_" + (s.stateName || "").toUpperCase().trim());
      if (!stateMap.has(key)) {
        stateMap.set(key, { ...s,
          totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0,
          overdueProjects: 0, totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
          totalDroppedUnits: 0, totalCentralRelease: 0, totalProjectCost: 0,
          totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0,
          totalNonInfraProjectCostSumForUnits: 0, totalCentralSupport: 0,
          totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
          total_central_uc_received: 0, total_state_uc_received: 0,
        });
      }
      const acc = stateMap.get(key);
      acc.totalProjects = addNum(acc.totalProjects, s.totalProjects);
      acc.completedProjects = addNum(acc.completedProjects, s.completedProjects);
      acc.wipProjects = addNum(acc.wipProjects, s.wipProjects);
      acc.notStartedProjects = addNum(acc.notStartedProjects, s.notStartedProjects);
      acc.totalGeoTaggedUnits = addNum(acc.totalGeoTaggedUnits, s.totalGeoTaggedUnits);
      acc.totalNonGeoTaggedUnits = addNum(acc.totalNonGeoTaggedUnits, s.totalNonGeoTaggedUnits);
      acc.totalDroppedUnits = addNum(acc.totalDroppedUnits, s.totalDroppedUnits);
      acc.totalCentralRelease = addNum(acc.totalCentralRelease, s.totalCentralRelease);
      acc.totalProjectCost = addNum(acc.totalProjectCost, s.totalProjectCost);
      acc.totalProjectCostForUnits = addNum(acc.totalProjectCostForUnits, s.totalProjectCostForUnits);
      acc.totalInfraProjectCostSumForUnits = addNum(acc.totalInfraProjectCostSumForUnits, s.totalInfraProjectCostSumForUnits);
      acc.totalNonInfraProjectCostSumForUnits = addNum(acc.totalNonInfraProjectCostSumForUnits, s.totalNonInfraProjectCostSumForUnits);
      acc.totalCentralSupport = addNum(acc.totalCentralSupport, s.totalCentralSupport);
      acc.totalCentralSupportForUnits = addNum(acc.totalCentralSupportForUnits, s.totalCentralSupportForUnits);
      acc.totalStateSupport = addNum(acc.totalStateSupport, s.totalStateSupport);
      acc.totalStateSupportForUnits = addNum(acc.totalStateSupportForUnits, s.totalStateSupportForUnits);
      acc.total_central_uc_received = addNum(acc.total_central_uc_received, s.total_central_uc_received);
      acc.total_state_uc_received = addNum(acc.total_state_uc_received, s.total_state_uc_received);
    }
  };

  addToMap(legacy);
  addToMap(modern);

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const total_central_uc_pending = Number(Math.max(0, acc.totalCentralSupport - acc.total_central_uc_received).toFixed(2));
    const total_state_uc_pending = Number(Math.max(0, acc.totalStateSupport - acc.total_state_uc_received).toFixed(2));
    return {
      ...acc,
      total_central_uc_pending,
      total_state_uc_pending,
      central_share_utilization_percentage: acc.totalCentralSupport > 0 ? (acc.total_central_uc_received / acc.totalCentralSupport) * 100 : 0,
      state_share_utilization_percentage: acc.totalStateSupport > 0 ? (acc.total_state_uc_received / acc.totalStateSupport) * 100 : 0,
    };
  }).sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return (a.stateName || "").localeCompare(b.stateName || "");
  });

  const overall = stateWise.reduce((acc, s) => {
    acc.totalProjects += s.totalProjects;
    acc.completedProjects += s.completedProjects;
    acc.wipProjects += s.wipProjects;
    acc.notStartedProjects += s.notStartedProjects;
    acc.totalGeoTaggedUnits += s.totalGeoTaggedUnits;
    acc.totalNonGeoTaggedUnits += s.totalNonGeoTaggedUnits;
    acc.totalDroppedUnits += s.totalDroppedUnits;
    acc.totalCentralRelease = Number((acc.totalCentralRelease + s.totalCentralRelease).toFixed(2));
    acc.totalProjectCost = Number((acc.totalProjectCost + s.totalProjectCost).toFixed(2));
    acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + s.totalProjectCostForUnits).toFixed(2));
    acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + s.totalInfraProjectCostSumForUnits).toFixed(2));
    acc.totalNonInfraProjectCostSumForUnits = Number((acc.totalNonInfraProjectCostSumForUnits + s.totalNonInfraProjectCostSumForUnits).toFixed(2));
    acc.totalCentralSupport = Number((acc.totalCentralSupport + s.totalCentralSupport).toFixed(2));
    acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + s.totalCentralSupportForUnits).toFixed(2));
    acc.totalStateSupport = Number((acc.totalStateSupport + s.totalStateSupport).toFixed(2));
    acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + s.totalStateSupportForUnits).toFixed(2));
    acc.total_central_uc_received = Number((acc.total_central_uc_received + s.total_central_uc_received).toFixed(2));
    acc.total_state_uc_received = Number((acc.total_state_uc_received + s.total_state_uc_received).toFixed(2));
    return acc;
  }, {
    totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
    totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalDroppedUnits: 0, totalCentralRelease: 0,
    totalProjectCost: 0, totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0,
    totalNonInfraProjectCostSumForUnits: 0, totalCentralSupport: 0, totalCentralSupportForUnits: 0,
    totalStateSupport: 0, totalStateSupportForUnits: 0, total_central_uc_received: 0, total_state_uc_received: 0,
  });

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return { overall, stateWise };
};

const getPmjvkStatewiseStatusCounts = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyStatewiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani === true) {
    return getNigraniLegacyStatewiseStatusCounts(filters);
  }
  const { status: statusFilter } = filters;

  const subqueryFilters = { ...filters };
  delete subqueryFilters.stateId;
  delete subqueryFilters.districtId;

  const { whereConditions, replacements, filterJoins } =
    await collectPmjvkDashboardConditions(subqueryFilters, {
      excludeStatusFilter: true,
      includeUnitGeoJoins: false,
    });

  const subqueryWhere = whereConditions.length > 0 ? `WHERE ${whereConditions.join(" AND ")}` : "";

  const query = `
    SELECT 
      s.name AS "stateName",
      s."Id" AS "stateId",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND p."lat" IS NOT NULL AND p."lng" IS NOT NULL THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND (p."lat" IS NULL OR p."lng" IS NULL) THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalNonGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitDropped", 0) ELSE 0 END), 0) AS "totalDroppedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitsCompleted", 0) ELSE 0 END), 0) AS "completedProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."workInProgressUnits", 0) ELSE 0 END), 0) AS "wipProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitsNotStarted", 0) ELSE 0 END), 0) AS "notStartedProjects",
      0 AS "overdueProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalProjectCost", 0)::numeric) ELSE 0 END), 0) AS "totalProjectCost",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."centralSupport", 0)::numeric) ELSE 0 END), 0) AS "totalCentralSupport",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."stateSupport", 0)::numeric) ELSE 0 END), 0) AS "totalStateSupport",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalCentralUcReceived", 0)::numeric) ELSE 0 END), 0) AS "totalCentralUcReceived",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalStateUcReceived", 0)::numeric) ELSE 0 END), 0) AS "totalStateUcReceived",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."total_central_release", 0)::numeric) ELSE 0 END), 0) AS "totalCentralRelease"
    FROM states s
    LEFT JOIN (
      SELECT 
        pud."Id" AS "unitId",
        pud."stateId",
        pud."districtId",
        pud."droppedUnit",
        pud."lat",
        pud."lng",
        pud."noOfUnitsCompleted",
        pud."noOfUnitsWorkInProgress",
        pud."noOfUnitsNotStarted",
        p."Id" AS "projectId",
        p."nUnits",
        p."unitDropped",
        p."unitsCompleted",
        p."workInProgressUnits",
        p."unitsNotStarted",
        pfd."totalProjectCost",
        pfd."centralSupport",
        pfd."stateSupport",
        pfd."totalCentralUcReceived",
        pfd."totalStateUcReceived",
        pfd."total_central_release",
        pud_primary."primaryUnitId"
      FROM "projectUnitDetails" pud
      ${filterJoins}
      LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
      LEFT JOIN (
        SELECT DISTINCT ON ("projectId")
          "Id" AS "primaryUnitId",
          "projectId"
        FROM "projectUnitDetails"
        WHERE COALESCE("isDeleted", 0) != 1
        ORDER BY "projectId", "Id" ASC
      ) pud_primary ON pud_primary."projectId" = p."Id"
      ${subqueryWhere}
    ) p ON p."stateId" = s."Id"
    GROUP BY s."Id", s.name
    ORDER BY s.name ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const stateWise = results.map((row) => {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);
    const overdueProjects = Number(row.overdueProjects || 0);

    const totalProjectCost = Number((Number(row.totalProjectCost || 0) / 100).toFixed(2));
    const totalCentralSupport = Number((Number(row.totalCentralSupport || 0) / 100).toFixed(2));
    const totalStateSupport = Number((Number(row.totalStateSupport || 0) / 100).toFixed(2));

    const totalCentralUcReceived = Number((Number(row.totalCentralUcReceived || 0) / 100).toFixed(2));
    const totalStateUcReceived = Number((Number(row.totalStateUcReceived || 0) / 100).toFixed(2));
    const totalCentralRelease = Number((Number(row.totalCentralRelease || 0) / 100).toFixed(2));

    const totalCentralUcPending = Number(Math.max(0, totalCentralSupport - totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, totalStateSupport - totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = totalCentralSupport > 0 ? (totalCentralUcReceived / totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = totalStateSupport > 0 ? (totalStateUcReceived / totalStateSupport) * 100 : 0;

    return {
      stateName: row.stateName,
      stateId: row.stateId,
      ...mapPmjvkAggregatedStatusCounts(
        {
          total: totalProjects,
          completed: completedProjects,
          wip: wipProjects,
          overdue: overdueProjects,
        },
        statusFilter
      ),
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      totalDroppedUnits,
      totalCentralRelease,
      totalProjectCost,
      totalProjectCostForUnits: totalProjectCost,
      totalInfraProjectCostSumForUnits: totalProjectCost,
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport,
      totalCentralSupportForUnits: totalCentralSupport,
      totalStateSupport,
      totalStateSupportForUnits: totalStateSupport,
      total_central_uc_received: totalCentralUcReceived,
      total_state_uc_received: totalStateUcReceived,
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  const overall = {
    ...reducePmjvkAggregatedStatusOverall(stateWise, statusFilter),
    totalGeoTaggedUnits: stateWise.reduce(
      (sum, row) => sum + Number(row.totalGeoTaggedUnits || 0),
      0
    ),
    totalNonGeoTaggedUnits: stateWise.reduce(
      (sum, row) => sum + Number(row.totalNonGeoTaggedUnits || 0),
      0
    ),
    totalDroppedUnits: stateWise.reduce(
      (sum, row) => sum + Number(row.totalDroppedUnits || 0),
      0
    ),
    totalCentralRelease: stateWise.reduce(
      (sum, row) => sum + Number(row.totalCentralRelease || 0),
      0
    ),
    totalProjectCost: Number(stateWise.reduce((sum, row) => sum + row.totalProjectCost, 0).toFixed(2)),
    totalProjectCostForUnits: Number(stateWise.reduce((sum, row) => sum + row.totalProjectCostForUnits, 0).toFixed(2)),
    totalInfraProjectCostSumForUnits: Number(stateWise.reduce((sum, row) => sum + row.totalInfraProjectCostSumForUnits, 0).toFixed(2)),
    totalNonInfraProjectCostSumForUnits: Number(stateWise.reduce((sum, row) => sum + row.totalNonInfraProjectCostSumForUnits, 0).toFixed(2)),
    totalCentralSupport: Number(stateWise.reduce((sum, row) => sum + row.totalCentralSupport, 0).toFixed(2)),
    totalCentralSupportForUnits: Number(stateWise.reduce((sum, row) => sum + row.totalCentralSupportForUnits, 0).toFixed(2)),
    totalStateSupport: Number(stateWise.reduce((sum, row) => sum + row.totalStateSupport, 0).toFixed(2)),
    totalStateSupportForUnits: Number(stateWise.reduce((sum, row) => sum + row.totalStateSupportForUnits, 0).toFixed(2)),
    total_central_uc_received: Number(stateWise.reduce((sum, row) => sum + row.total_central_uc_received, 0).toFixed(2)),
    total_state_uc_received: Number(stateWise.reduce((sum, row) => sum + row.total_state_uc_received, 0).toFixed(2)),
  };

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    stateWise,
  };
};

const mergeDistrictwiseResults = (legacy, modern) => {
  const addNum = (a, b) => Number(((a || 0) + (b || 0)).toFixed(2));
  const distMap = new Map();

  const addToMap = (result) => {
    for (const d of result.districtWise || []) {
      const key = d.districtId || ("UNKNOWN_" + (d.districtName || "").toUpperCase().trim());
      if (!distMap.has(key)) {
        distMap.set(key, { ...d,
          totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0,
          overdueProjects: 0, totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
          totalProjectCost: 0, totalProjectCostForUnits: 0,
          totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
          totalCentralSupport: 0, totalCentralSupportForUnits: 0,
          totalStateSupport: 0, totalStateSupportForUnits: 0,
          total_central_uc_received: 0, total_state_uc_received: 0,
        });
      }
      const acc = distMap.get(key);
      acc.totalProjects = addNum(acc.totalProjects, d.totalProjects);
      acc.completedProjects = addNum(acc.completedProjects, d.completedProjects);
      acc.wipProjects = addNum(acc.wipProjects, d.wipProjects);
      acc.notStartedProjects = addNum(acc.notStartedProjects, d.notStartedProjects);
      acc.totalGeoTaggedUnits = addNum(acc.totalGeoTaggedUnits, d.totalGeoTaggedUnits);
      acc.totalNonGeoTaggedUnits = addNum(acc.totalNonGeoTaggedUnits, d.totalNonGeoTaggedUnits);
      acc.totalProjectCost = addNum(acc.totalProjectCost, d.totalProjectCost);
      acc.totalProjectCostForUnits = addNum(acc.totalProjectCostForUnits, d.totalProjectCostForUnits);
      acc.totalInfraProjectCostSumForUnits = addNum(acc.totalInfraProjectCostSumForUnits, d.totalInfraProjectCostSumForUnits);
      acc.totalNonInfraProjectCostSumForUnits = addNum(acc.totalNonInfraProjectCostSumForUnits, d.totalNonInfraProjectCostSumForUnits);
      acc.totalCentralSupport = addNum(acc.totalCentralSupport, d.totalCentralSupport);
      acc.totalCentralSupportForUnits = addNum(acc.totalCentralSupportForUnits, d.totalCentralSupportForUnits);
      acc.totalStateSupport = addNum(acc.totalStateSupport, d.totalStateSupport);
      acc.totalStateSupportForUnits = addNum(acc.totalStateSupportForUnits, d.totalStateSupportForUnits);
      acc.total_central_uc_received = addNum(acc.total_central_uc_received, d.total_central_uc_received);
      acc.total_state_uc_received = addNum(acc.total_state_uc_received, d.total_state_uc_received);
    }
  };

  addToMap(legacy);
  addToMap(modern);

  const districtWise = Array.from(distMap.values()).map((acc) => {
    const total_central_uc_pending = Number(Math.max(0, acc.totalCentralSupport - acc.total_central_uc_received).toFixed(2));
    const total_state_uc_pending = Number(Math.max(0, acc.totalStateSupport - acc.total_state_uc_received).toFixed(2));
    return {
      ...acc,
      total_central_uc_pending,
      total_state_uc_pending,
      central_share_utilization_percentage: acc.totalCentralSupport > 0 ? (acc.total_central_uc_received / acc.totalCentralSupport) * 100 : 0,
      state_share_utilization_percentage: acc.totalStateSupport > 0 ? (acc.total_state_uc_received / acc.totalStateSupport) * 100 : 0,
    };
  }).sort((a, b) => b.totalCentralSupport - a.totalCentralSupport);

  const overall = districtWise.reduce((acc, d) => {
    acc.totalProjects += d.totalProjects;
    acc.completedProjects += d.completedProjects;
    acc.wipProjects += d.wipProjects;
    acc.notStartedProjects += d.notStartedProjects;
    acc.totalGeoTaggedUnits += d.totalGeoTaggedUnits;
    acc.totalNonGeoTaggedUnits += d.totalNonGeoTaggedUnits;
    acc.totalProjectCost = Number((acc.totalProjectCost + d.totalProjectCost).toFixed(2));
    acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + d.totalProjectCostForUnits).toFixed(2));
    acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + d.totalInfraProjectCostSumForUnits).toFixed(2));
    acc.totalCentralSupport = Number((acc.totalCentralSupport + d.totalCentralSupport).toFixed(2));
    acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + d.totalCentralSupportForUnits).toFixed(2));
    acc.totalStateSupport = Number((acc.totalStateSupport + d.totalStateSupport).toFixed(2));
    acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + d.totalStateSupportForUnits).toFixed(2));
    acc.total_central_uc_received = Number((acc.total_central_uc_received + d.total_central_uc_received).toFixed(2));
    acc.total_state_uc_received = Number((acc.total_state_uc_received + d.total_state_uc_received).toFixed(2));
    return acc;
  }, {
    totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
    totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalProjectCost: 0,
    totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
    totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
    total_central_uc_received: 0, total_state_uc_received: 0,
  });
  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return { overall, districtWise };
};

const getPmjvkDistrictwiseStatusCounts = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  if (isMsdp === true) {
    return getPmjvkLegacyDistrictwiseStatusCounts(addLegacyYearFilter(filters, isMsdp));
  }
  if (isMsdp === "all") {
    const [legacy, modern] = await Promise.all([
      getPmjvkLegacyDistrictwiseStatusCounts({ ...filters, yearUpTo: "2017-18", yearFrom: undefined }),
      getPmjvkDistrictwiseStatusCounts({ ...filters, isMsdp: "false" }),
    ]);
    return mergeDistrictwiseResults(legacy, modern);
  }
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false) {
    return getPmjvkLegacyDistrictwiseStatusCounts(filters);
  }
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseStatusCounts(filters);
  }
  const { stateId, status: statusFilter } = filters;

  const subqueryFilters = { ...filters };
  delete subqueryFilters.stateId;
  delete subqueryFilters.districtId;

  const { whereConditions, replacements, filterJoins } =
    await collectPmjvkDashboardConditions(subqueryFilters, {
      excludeStatusFilter: true,
      includeUnitGeoJoins: false,
    });

  const geoWhereConditions = [];
  if (hasFilterValue(stateId)) {
    geoWhereConditions.push(`d."stateId" = :stateId`);
    replacements.stateId = stateId;
  }

  const geoWhereClause =
    geoWhereConditions.length > 0
      ? ` WHERE ${geoWhereConditions.join(" AND ")} `
      : "";

  const subqueryWhere = whereConditions.length > 0 ? `WHERE ${whereConditions.join(" AND ")}` : "";

  const query = `
    SELECT 
      d.name AS "districtName",
      d."Id" AS "districtId",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND p."lat" IS NOT NULL AND p."lng" IS NOT NULL THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND (p."lat" IS NULL OR p."lng" IS NULL) THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalNonGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitsCompleted", 0) ELSE 0 END), 0) AS "completedProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."workInProgressUnits", 0) ELSE 0 END), 0) AS "wipProjects",
      0 AS "overdueProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalProjectCost", 0)::numeric) ELSE 0 END), 0) AS "totalProjectCost",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."centralSupport", 0)::numeric) ELSE 0 END), 0) AS "totalCentralSupport",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."stateSupport", 0)::numeric) ELSE 0 END), 0) AS "totalStateSupport",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalCentralUcReceived", 0)::numeric) ELSE 0 END), 0) AS "totalCentralUcReceived",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN (COALESCE(p."totalStateUcReceived", 0)::numeric) ELSE 0 END), 0) AS "totalStateUcReceived"
    FROM districts d
    LEFT JOIN (
      SELECT 
        pud."Id" AS "unitId",
        pud."stateId",
        pud."districtId",
        pud."droppedUnit",
        pud."lat",
        pud."lng",
        pud."noOfUnitsCompleted",
        pud."noOfUnitsWorkInProgress",
        pud."noOfUnitsNotStarted",
        p."Id" AS "projectId",
        p."nUnits",
        p."unitDropped",
        p."unitsCompleted",
        p."workInProgressUnits",
        p."unitsNotStarted",
        pfd."totalProjectCost",
        pfd."centralSupport",
        pfd."stateSupport",
        pfd."totalCentralUcReceived",
        pfd."totalStateUcReceived",
        pud_primary."primaryUnitId"
      FROM "projectUnitDetails" pud
      ${filterJoins}
      LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
      LEFT JOIN (
        SELECT DISTINCT ON ("projectId")
          "Id" AS "primaryUnitId",
          "projectId"
        FROM "projectUnitDetails"
        WHERE COALESCE("isDeleted", 0) != 1
        ORDER BY "projectId", "Id" ASC
      ) pud_primary ON pud_primary."projectId" = p."Id"
      ${subqueryWhere}
    ) p ON p."districtId" = d."Id"
    ${geoWhereClause}
    GROUP BY d."Id", d.name
    ORDER BY d.name ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const districtWise = results.map((row) => {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);
    const overdueProjects = Number(row.overdueProjects || 0);

    const totalProjectCost = Number((Number(row.totalProjectCost || 0) / 100).toFixed(2));
    const totalCentralSupport = Number((Number(row.totalCentralSupport || 0) / 100).toFixed(2));
    const totalStateSupport = Number((Number(row.totalStateSupport || 0) / 100).toFixed(2));

    const totalCentralUcReceived = Number((Number(row.totalCentralUcReceived || 0) / 100).toFixed(2));
    const totalStateUcReceived = Number((Number(row.totalStateUcReceived || 0) / 100).toFixed(2));

    const totalCentralUcPending = Number(Math.max(0, totalCentralSupport - totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, totalStateSupport - totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = totalCentralSupport > 0 ? (totalCentralUcReceived / totalCentralSupport) * 100 : 0;
    const state_share_utilization_percentage = totalStateSupport > 0 ? (totalStateUcReceived / totalStateSupport) * 100 : 0;

    return {
      districtName: row.districtName,
      districtId: row.districtId,
      ...mapPmjvkAggregatedStatusCounts(
        {
          total: totalProjects,
          completed: completedProjects,
          wip: wipProjects,
          overdue: overdueProjects,
        },
        statusFilter
      ),
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
      totalProjectCost,
      totalProjectCostForUnits: totalProjectCost,
      totalInfraProjectCostSumForUnits: totalProjectCost,
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport,
      totalCentralSupportForUnits: totalCentralSupport,
      totalStateSupport,
      totalStateSupportForUnits: totalStateSupport,
      total_central_uc_received: totalCentralUcReceived,
      total_state_uc_received: totalStateUcReceived,
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
    };
  });

  districtWise.sort((a, b) => b.totalCentralSupport - a.totalCentralSupport);

  const overall = {
    ...reducePmjvkAggregatedStatusOverall(districtWise, statusFilter),
    totalGeoTaggedUnits: districtWise.reduce(
      (sum, row) => sum + Number(row.totalGeoTaggedUnits || 0),
      0
    ),
    totalNonGeoTaggedUnits: districtWise.reduce(
      (sum, row) => sum + Number(row.totalNonGeoTaggedUnits || 0),
      0
    ),
    totalProjectCost: Number(districtWise.reduce((sum, row) => sum + row.totalProjectCost, 0).toFixed(2)),
    totalProjectCostForUnits: Number(districtWise.reduce((sum, row) => sum + row.totalProjectCostForUnits, 0).toFixed(2)),
    totalInfraProjectCostSumForUnits: Number(districtWise.reduce((sum, row) => sum + row.totalInfraProjectCostSumForUnits, 0).toFixed(2)),
    totalNonInfraProjectCostSumForUnits: Number(districtWise.reduce((sum, row) => sum + row.totalNonInfraProjectCostSumForUnits, 0).toFixed(2)),
    totalCentralSupport: Number(districtWise.reduce((sum, row) => sum + row.totalCentralSupport, 0).toFixed(2)),
    totalCentralSupportForUnits: Number(districtWise.reduce((sum, row) => sum + row.totalCentralSupportForUnits, 0).toFixed(2)),
    totalStateSupport: Number(districtWise.reduce((sum, row) => sum + row.totalStateSupport, 0).toFixed(2)),
    totalStateSupportForUnits: Number(districtWise.reduce((sum, row) => sum + row.totalStateSupportForUnits, 0).toFixed(2)),
    total_central_uc_received: Number(districtWise.reduce((sum, row) => sum + row.total_central_uc_received, 0).toFixed(2)),
    total_state_uc_received: Number(districtWise.reduce((sum, row) => sum + row.total_state_uc_received, 0).toFixed(2)),
  };

  overall.total_central_uc_pending = Number(Math.max(0, overall.totalCentralSupport - overall.total_central_uc_received).toFixed(2));
  overall.total_state_uc_pending = Number(Math.max(0, overall.totalStateSupport - overall.total_state_uc_received).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? (overall.total_central_uc_received / overall.totalCentralSupport) * 100 : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? (overall.total_state_uc_received / overall.totalStateSupport) * 100 : 0;

  return {
    overall,
    districtWise,
  };
};

const mergeYearwiseResults = (legacy, modern) => {
  const yearMap = new Map();

  const addToMap = (result) => {
    for (const y of result.yearWise || []) {
      const key = String(y.year || "Unknown");
      if (!yearMap.has(key)) {
        yearMap.set(key, { ...y,
          totalProjects: 0, totalDroppedUnits: 0, completedProjects: 0, wipProjects: 0,
          notStartedProjects: 0, overdueProjects: 0,
          totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0,
        });
      }
      const acc = yearMap.get(key);
      acc.totalProjects += Number(y.totalProjects || 0);
      acc.totalDroppedUnits += Number(y.totalDroppedUnits || 0);
      acc.completedProjects += Number(y.completedProjects || 0);
      acc.wipProjects += Number(y.wipProjects || 0);
      acc.notStartedProjects += Number(y.notStartedProjects || 0);
      acc.totalGeoTaggedUnits += Number(y.totalGeoTaggedUnits || 0);
      acc.totalNonGeoTaggedUnits += Number(y.totalNonGeoTaggedUnits || 0);
    }
  };

  addToMap(legacy);
  addToMap(modern);

  const yearWise = Array.from(yearMap.values()).sort((a, b) =>
    String(b.year).localeCompare(String(a.year))
  );

  const overall = yearWise.reduce((acc, y) => {
    acc.totalProjects += y.totalProjects;
    acc.totalDroppedUnits += y.totalDroppedUnits;
    acc.completedProjects += y.completedProjects;
    acc.wipProjects += y.wipProjects;
    acc.notStartedProjects += y.notStartedProjects;
    acc.totalGeoTaggedUnits += y.totalGeoTaggedUnits;
    acc.totalNonGeoTaggedUnits += y.totalNonGeoTaggedUnits;
    return acc;
  }, { totalProjects: 0, totalDroppedUnits: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0, totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0 });

  return { overall, yearWise };
};

const getPmjvkYearwiseStatusCounts = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false) {
    // MSDP legacy: 2018-19 onwards only
    return getPmjvkLegacyYearwiseStatusCounts({ ...filters, yearFrom: "2018-19" });
  }
  if (isMsdp === true) {
    // MSDP legacy: up to 2017-18 only
    return getPmjvkLegacyYearwiseStatusCounts({ ...filters, yearUpTo: "2017-18" });
  }
  if (isMsdp === "all") {
    // Full MSDP legacy: all years combined (no year filter)
    return getPmjvkLegacyYearwiseStatusCounts({ ...filters, isMsdp: "false" });
  }
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseStatusCounts(filters);
  }
  return getPmjvkYearwiseStatusCountsModern(filters);
};

const getPmjvkYearwiseStatusCountsModern = async (filters = {}) => {
  const { status: statusFilter, yearFrom } = filters;

  const subqueryFilters = { ...filters };
  delete subqueryFilters.year;

  const { whereConditions, replacements, filterJoins } =
    await collectPmjvkDashboardConditions(subqueryFilters, {
      excludeStatusFilter: true,
      includeUnitGeoJoins: false,
    });

  const subqueryWhere = whereConditions.length > 0 ? `WHERE ${whereConditions.join(" AND ")}` : "";
  const yearFromSql = yearFrom ? `AND fy."startYear" >= ${Number(yearFrom)}` : "";

  const query = `
    SELECT
      fy."startYear"::TEXT AS "year",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."nUnits", 0) ELSE 0 END), 0) AS "totalProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitDropped", 0) ELSE 0 END), 0) AS "totalDroppedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND p."lat" IS NOT NULL AND p."lng" IS NOT NULL THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" AND (p."lat" IS NULL OR p."lng" IS NULL) THEN (COALESCE(p."nUnits", 0) - COALESCE(p."unitDropped", 0)) ELSE 0 END), 0) AS "totalNonGeoTaggedUnits",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."unitsCompleted", 0) ELSE 0 END), 0) AS "completedProjects",
      COALESCE(SUM(CASE WHEN p."unitId" = p."primaryUnitId" THEN COALESCE(p."workInProgressUnits", 0) ELSE 0 END), 0) AS "wipProjects",
      0 AS "overdueProjects"
    FROM "financialYears" fy
    INNER JOIN (
      SELECT
        pud."Id" AS "unitId",
        pud."droppedUnit",
        pud."lat",
        pud."lng",
        pud."noOfUnitsCompleted",
        pud."noOfUnitsWorkInProgress",
        pud."noOfUnitsNotStarted",
        p."Id" AS "projectId",
        p."nUnits",
        p."unitDropped",
        p."unitsCompleted",
        p."workInProgressUnits",
        p."unitsNotStarted",
        p."yearApproval" AS "yearApprovalId",
        pud_primary."primaryUnitId"
      FROM "projectUnitDetails" pud
      ${filterJoins}
      LEFT JOIN (
        SELECT DISTINCT ON ("projectId")
          "Id" AS "primaryUnitId",
          "projectId"
        FROM "projectUnitDetails"
        WHERE COALESCE("isDeleted", 0) != 1
        ORDER BY "projectId", "Id" ASC
      ) pud_primary ON pud_primary."projectId" = p."Id"
      ${subqueryWhere}
    ) p ON p."yearApprovalId" = fy."Id"
    WHERE TRUE ${yearFromSql}
    GROUP BY fy."startYear"
    ORDER BY fy."startYear" DESC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const yearWise = results.map((row) => {
    const totalProjects = Number(row.totalProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const overdueProjects = Number(row.overdueProjects || 0);

    return {
      year: row.year,
      totalProjects,
      totalDroppedUnits,
      ...mapPmjvkAggregatedStatusCounts(
        {
          total: totalProjects - totalDroppedUnits,
          completed: completedProjects,
          wip: wipProjects,
          overdue: overdueProjects,
        },
        statusFilter
      ),
      totalGeoTaggedUnits: Number(row.totalGeoTaggedUnits || 0),
      totalNonGeoTaggedUnits: Number(row.totalNonGeoTaggedUnits || 0),
    };
  });

  return {
    overall: {
      ...reducePmjvkAggregatedStatusOverall(yearWise, statusFilter),
      totalProjects: yearWise.reduce((sum, row) => sum + row.totalProjects, 0),
      totalDroppedUnits: yearWise.reduce((sum, row) => sum + row.totalDroppedUnits, 0),
      totalGeoTaggedUnits: yearWise.reduce((sum, row) => sum + Number(row.totalGeoTaggedUnits || 0), 0),
      totalNonGeoTaggedUnits: yearWise.reduce((sum, row) => sum + Number(row.totalNonGeoTaggedUnits || 0), 0),
    },
    yearWise,
  };
};

const mergeGeotaggedBreakdownResults = (legacy, modern) => {
  const stateMap = new Map();

  const addToMap = (result) => {
    for (const s of result.stateWise || []) {
      const key = s.stateId || ("UNKNOWN_" + (s.stateName || "").toUpperCase().trim());
      if (!stateMap.has(key)) {
        stateMap.set(key, { stateId: s.stateId, stateName: s.stateName, geoTagged: 0, nonGeoTagged: 0, total: 0 });
      }
      const acc = stateMap.get(key);
      acc.geoTagged += Number(s.geoTagged || 0);
      acc.nonGeoTagged += Number(s.nonGeoTagged || 0);
      acc.total += Number(s.total || 0);
    }
  };

  addToMap(legacy);
  addToMap(modern);

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const { geoTagged, nonGeoTagged, total } = acc;
    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    return {
      stateId: acc.stateId,
      stateName: acc.stateName,
      geoTagged,
      nonGeoTagged,
      total,
      percentageGeoTagged: total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0,
      percentageNonGeoTagged: total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0,
    };
  }).sort((a, b) => {
    if (a.stateName === "Unknown") return 1;
    if (b.stateName === "Unknown") return -1;
    return b.geoTagged - a.geoTagged;
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      percentageGeoTagged: overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0,
      percentageNonGeoTagged: overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0,
    },
    stateWise,
  };
};

const getPmjvkStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyStatewiseGeotaggedBreakdown(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani === true) {
    return getNigraniLegacyStatewiseGeotaggedBreakdown(filters);
  }
  const { whereClause, replacements, filterJoins, financialJoin } =
    await buildPmjvkDashboardFilters(filters, {
      includeMsdpUcCertificateJoin: false,
      includeUnitGeoJoins: true,
    });

  const extraWhere = whereClause
    ? `${whereClause} AND s_join."Id" IS NOT NULL AND COALESCE(pud."droppedUnit", 0) = 0 `
    : ' WHERE s_join."Id" IS NOT NULL AND COALESCE(pud."droppedUnit", 0) = 0 ';

  const query = `
    SELECT 
      s_join."Id" AS "stateId",
      s_join."name" AS "stateName",
      SUM(CASE WHEN pud."lat" IS NOT NULL AND pud."lng" IS NOT NULL THEN 1 ELSE 0 END)::int AS "geoTagged",
      SUM(CASE WHEN pud."lat" IS NULL OR pud."lng" IS NULL THEN 1 ELSE 0 END)::int AS "nonGeoTagged",
      COUNT(pud."Id")::int AS "total"
    FROM "projectUnitDetails" pud
    ${filterJoins}
    ${financialJoin}
    ${extraWhere}
    GROUP BY s_join."Id", s_join."name"
    ORDER BY "geoTagged" DESC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
    logging: console.log
  });

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;

  const stateWise = results.map((row) => {
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const nonGeoTagged = parseInt(row.nonGeoTagged || 0, 10);
    console.log("non geo tagged", nonGeoTagged)
    const total = parseInt(row.total || 0, 10);
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;

    return {
      stateId: row.stateId,
      stateName: row.stateName || "Unknown",
      geoTagged,
      nonGeoTagged,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
    };
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
    },
    stateWise,
  };
};

const getPmjvkDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  if (!hasFilterValue(filters.stateId)) {
    const error = new Error("stateId is required");
    error.statusCode = 400;
    throw error;
  }

  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyDistrictwiseGeotaggedBreakdown(
      addLegacyYearFilter(filters, isMsdp)
    );
  }
  if (isNigrani === true) {
    return getNigraniLegacyDistrictwiseGeotaggedBreakdown(filters);
  }

  const { stateId } = filters;
  const { whereClause, replacements, filterJoins, financialJoin } =
    await buildPmjvkDashboardFilters(filters, {
      includeMsdpUcCertificateJoin: false,
      includeUnitGeoJoins: true,
    });

  replacements.stateId = stateId;

  const extraWhere = whereClause
    ? `${whereClause} AND d_join."Id" IS NOT NULL AND s_join."Id" = :stateId AND COALESCE(pud."droppedUnit", 0) = 0 `
    : ' WHERE d_join."Id" IS NOT NULL AND s_join."Id" = :stateId AND COALESCE(pud."droppedUnit", 0) = 0 ';

  const query = `
    SELECT 
      d_join."Id" AS "districtId",
      d_join."name" AS "districtName",
      SUM(CASE WHEN pud."lat" IS NOT NULL AND pud."lng" IS NOT NULL THEN 1 ELSE 0 END)::int AS "geoTagged",
      SUM(CASE WHEN pud."lat" IS NULL OR pud."lng" IS NULL THEN 1 ELSE 0 END)::int AS "nonGeoTagged",
      COUNT(pud."Id")::int AS "total"
    FROM "projectUnitDetails" pud
    ${filterJoins}
    ${financialJoin}
    ${extraWhere}
    GROUP BY d_join."Id", d_join."name"
    ORDER BY "geoTagged" DESC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;

  const districtWise = results.map((row) => {
    const geoTagged = parseInt(row.geoTagged || 0, 10);
    const nonGeoTagged = parseInt(row.nonGeoTagged || 0, 10);
    const total = parseInt(row.total || 0, 10);
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;

    return {
      districtId: row.districtId,
      districtName: row.districtName || "Unknown",
      geoTagged,
      nonGeoTagged,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
    };
  });

  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const overallPercentageGeoTagged = overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0;
  const overallPercentageNonGeoTagged = overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0;

  return {
    overall: {
      totalGeoTaggedUnits: totalGeoTagged,
      totalNonGeoTaggedUnits: totalNonGeoTagged,
      totalUnits: overallTotal,
      totalEligibleForGeotagging: overallTotal,
      percentageGeoTagged: overallPercentageGeoTagged,
      percentageNonGeoTagged: overallPercentageNonGeoTagged,
    },
    districtWise,
  };
};

const mergeYearwiseUcStatusResults = (legacy, modern) => {
  const addNum = (a, b) => Number(((a || 0) + (b || 0)).toFixed(2));
  const yearMap = new Map();

  const addToMap = (result) => {
    for (const y of result.yearWise || []) {
      const key = String(y.year || "Unknown");
      if (!yearMap.has(key)) {
        yearMap.set(key, { year: y.year,
          sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0,
          notStarted: 0, tbd: 0, totalProjectCost: 0,
          totalCentralSupport: 0, totalStateSupport: 0,
          totalCentralUcReceived: 0, totalStateUcReceived: 0,
        });
      }
      const acc = yearMap.get(key);
      acc.sanctioned += Number(y.sanctioned || 0);
      acc.dropped += Number(y.dropped || 0);
      acc.net += Number(y.net || 0);
      acc.completed += Number(y.completed || 0);
      acc.wip += Number(y.wip || 0);
      acc.notStarted += Number(y.notStarted || 0);
      acc.tbd += Number(y.tbd || 0);
      acc.totalProjectCost = addNum(acc.totalProjectCost, y.totalProjectCost);
      acc.totalCentralSupport = addNum(acc.totalCentralSupport, y.totalCentralSupport);
      acc.totalStateSupport = addNum(acc.totalStateSupport, y.totalStateSupport);
      acc.totalCentralUcReceived = addNum(acc.totalCentralUcReceived, y.totalCentralUcReceived);
      acc.totalStateUcReceived = addNum(acc.totalStateUcReceived, y.totalStateUcReceived);
    }
  };

  addToMap(legacy);
  addToMap(modern);

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    const totalCentralUcPending = Number(Math.max(0, acc.totalCentralSupport - acc.totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, acc.totalStateSupport - acc.totalStateUcReceived).toFixed(2));
    return {
      ...acc,
      totalCentralUcPending,
      totalStateUcPending,
      pendingUcCr: Number((totalCentralUcPending / 100).toFixed(2)),
      central_share_utilization_percentage: acc.totalCentralSupport > 0 ? Number(((acc.totalCentralUcReceived / acc.totalCentralSupport) * 100).toFixed(2)) : 0,
      state_share_utilization_percentage: acc.totalStateSupport > 0 ? Number(((acc.totalStateUcReceived / acc.totalStateSupport) * 100).toFixed(2)) : 0,
      overall_uc_percentage: acc.totalCentralSupport > 0
        ? Number(((acc.totalCentralUcReceived / acc.totalCentralSupport) * 100).toFixed(2)) : 0,
    };
  }).sort((a, b) => String(a.year).localeCompare(String(b.year)));

  const overall = yearWise.reduce((acc, row) => {
    acc.sanctioned += row.sanctioned; acc.dropped += row.dropped; acc.net += row.net;
    acc.completed += row.completed; acc.wip += row.wip; acc.notStarted += row.notStarted; acc.tbd += row.tbd;
    acc.totalProjectCost = addNum(acc.totalProjectCost, row.totalProjectCost);
    acc.totalCentralSupport = addNum(acc.totalCentralSupport, row.totalCentralSupport);
    acc.totalStateSupport = addNum(acc.totalStateSupport, row.totalStateSupport);
    acc.totalCentralUcReceived = addNum(acc.totalCentralUcReceived, row.totalCentralUcReceived);
    acc.totalStateUcReceived = addNum(acc.totalStateUcReceived, row.totalStateUcReceived);
    return acc;
  }, { sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0, notStarted: 0, tbd: 0, totalProjectCost: 0, totalCentralSupport: 0, totalStateSupport: 0, totalCentralUcReceived: 0, totalStateUcReceived: 0 });

  overall.totalCentralUcPending = Number(Math.max(0, overall.totalCentralSupport - overall.totalCentralUcReceived).toFixed(2));
  overall.totalStateUcPending = Number(Math.max(0, overall.totalStateSupport - overall.totalStateUcReceived).toFixed(2));
  overall.pendingUcCr = Number((overall.totalCentralUcPending / 100).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0 ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2)) : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0 ? Number(((overall.totalStateUcReceived / overall.totalStateSupport) * 100).toFixed(2)) : 0;
  overall.overall_uc_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2)) : 0;
  overall.ucUnderEvalCr = legacy?.overall?.ucUnderEvalCr ?? modern?.overall?.ucUnderEvalCr ?? 0;
  if (legacy?.overall?.msdpPendingUcCr != null) {
    overall.msdpPendingUcCr = legacy.overall.msdpPendingUcCr;
  }

  return { overall, yearWise };
};

const getPmjvkYearwiseUcStatus = async (filters = {}) => {
  const isMsdp = parseIsMsdp(filters.isMsdp);
  const isNigrani = parseIsNigrani(filters.isNigrani);
  if (isMsdp === false || isMsdp === true || isMsdp === "all") {
    return getPmjvkLegacyYearwiseUcStatus(addLegacyYearFilter(filters, isMsdp));
  }
  if (isNigrani === true) {
    return getNigraniLegacyYearwiseUcStatus(filters);
  }
  const { status: statusFilter } = filters;
  const { conditions, replacements } = await buildPmjvkLegacyActiveFilters(filters, "p");
  const joinSql = conditions.join(" AND ");

  const query = `
    SELECT
      fy."startYear"::TEXT AS "year",
      SUM(p."nUnits") AS "sanctioned",
      SUM(COALESCE(p."unitDropped", 0)) AS "dropped",
      SUM(p."nUnits" - COALESCE(p."unitDropped", 0)) AS "net",
      SUM(p."unitsCompleted") AS "completed",
      SUM(p."workInProgressUnits") AS "wip",
      SUM(p."unitsNotStarted") AS "notStarted",
      SUM(COALESCE(p."droppedUnitsNumber", 0)) AS "tbd",
      SUM(pfd."totalProjectCost") AS "totalProjectCost",
      SUM(pfd."centralSupport") AS "totalCentralSupport",
      SUM(pfd."stateSupport") AS "totalStateSupport",
      SUM(pfd."totalCentralUcReceived") AS "totalCentralUcReceived",
      SUM(pfd."totalStateUcReceived") AS "totalStateUcReceived"
    FROM "financialYears" fy
    INNER JOIN projects p ON p."yearApproval" = fy."Id" AND (${joinSql})
    LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
    GROUP BY fy."startYear"
    ORDER BY fy."startYear" ASC
  `;

  const results = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const yearWise = results.map((row) => {
    const sanctioned = Number(row.sanctioned || 0);
    const dropped = Number(row.dropped || 0);
    const net = Number(row.net || 0);
    const completed = Number(row.completed || 0);
    const wip = Number(row.wip || 0);
    const notStarted = Number(row.notStarted || 0);
    const tbd = Number(row.tbd || 0);

    const totalCentralSupport = Number((Number(row.totalCentralSupport || 0) / 100).toFixed(2));
    const totalStateSupport = Number((Number(row.totalStateSupport || 0) / 100).toFixed(2));
    const totalCentralUcReceived = Number((Number(row.totalCentralUcReceived || 0) / 100).toFixed(2));
    const totalStateUcReceived = Number((Number(row.totalStateUcReceived || 0) / 100).toFixed(2));

    const totalCentralUcPending = Number(Math.max(0, totalCentralSupport - totalCentralUcReceived).toFixed(2));
    const totalStateUcPending = Number(Math.max(0, totalStateSupport - totalStateUcReceived).toFixed(2));

    const central_share_utilization_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const state_share_utilization_percentage = totalStateSupport > 0
      ? Number(((totalStateUcReceived / totalStateSupport) * 100).toFixed(2))
      : 0;
    const overall_uc_percentage = totalCentralSupport > 0
      ? Number(((totalCentralUcReceived / totalCentralSupport) * 100).toFixed(2))
      : 0;
    const pendingUcCr = Number((totalCentralUcPending / 100).toFixed(2));

    const counts = normalizePmjvkStatusCountsForFilter(
      {
        totalProjects: net,
        completedProjects: completed,
        wipProjects: wip,
        notStartedProjects: notStarted,
        overdueProjects: 0,
      },
      statusFilter
    );

    return {
      year: row.year,
      sanctioned,
      dropped,
      net: counts.totalProjects,
      completed: counts.completedProjects,
      wip: counts.wipProjects,
      notStarted: counts.notStartedProjects,
      tbd,
      totalProjectCost: Number((Number(row.totalProjectCost || 0) / 100).toFixed(2)),
      totalCentralSupport,
      totalStateSupport,
      totalCentralUcReceived,
      totalStateUcReceived,
      totalCentralUcPending,
      totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      overall_uc_percentage,
      pendingUcCr,
    };
  });

  const overall = yearWise.reduce(
    (acc, row) => {
      acc.sanctioned += row.sanctioned;
      acc.dropped += row.dropped;
      acc.net += row.net;
      acc.completed += row.completed;
      acc.wip += row.wip;
      acc.notStarted += row.notStarted;
      acc.tbd += row.tbd;
      acc.totalProjectCost = Number((acc.totalProjectCost + row.totalProjectCost).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + row.totalCentralSupport).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + row.totalStateSupport).toFixed(2));
      acc.totalCentralUcReceived = Number((acc.totalCentralUcReceived + row.totalCentralUcReceived).toFixed(2));
      acc.totalStateUcReceived = Number((acc.totalStateUcReceived + row.totalStateUcReceived).toFixed(2));
      return acc;
    },
    {
      sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0,
      notStarted: 0, tbd: 0, totalProjectCost: 0,
      totalCentralSupport: 0, totalStateSupport: 0,
      totalCentralUcReceived: 0, totalStateUcReceived: 0,
    }
  );

  overall.totalCentralUcPending = Number(Math.max(0, overall.totalCentralSupport - overall.totalCentralUcReceived).toFixed(2));
  overall.totalStateUcPending = Number(Math.max(0, overall.totalStateSupport - overall.totalStateUcReceived).toFixed(2));
  overall.pendingUcCr = Number((overall.totalCentralUcPending / 100).toFixed(2));
  overall.central_share_utilization_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;
  overall.state_share_utilization_percentage = overall.totalStateSupport > 0
    ? Number(((overall.totalStateUcReceived / overall.totalStateSupport) * 100).toFixed(2))
    : 0;
  overall.overall_uc_percentage = overall.totalCentralSupport > 0
    ? Number(((overall.totalCentralUcReceived / overall.totalCentralSupport) * 100).toFixed(2))
    : 0;

  return { overall, yearWise };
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

const withCaching = (fn, name, ttl = 300) => {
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
  getPmjvkDashboardSectorWise: withCaching(
    getPmjvkDashboardSectorWise,
    "getPmjvkDashboardSectorWise"
  ),
  getPmjvkDashboardProjectUnitsPaginated: withCaching(getPmjvkDashboardProjectUnitsPaginated, "getPmjvkDashboardProjectUnitsPaginated"),
  getPmjvkDashboardHeaderData: withCaching(getPmjvkDashboardHeaderData, "getPmjvkDashboardHeaderData"),
  getPmjvkStatewiseStatusCounts: withCaching(getPmjvkStatewiseStatusCounts, "getPmjvkStatewiseStatusCounts"),
  getPmjvkDistrictwiseStatusCounts: withCaching(getPmjvkDistrictwiseStatusCounts, "getPmjvkDistrictwiseStatusCounts"),
  getPmjvkYearwiseStatusCounts: withCaching(getPmjvkYearwiseStatusCounts, "getPmjvkYearwiseStatusCounts"),
  getPmjvkStatewiseAspirationalBlockCounts: withCaching(getPmjvkStatewiseAspirationalBlockCounts, "getPmjvkStatewiseAspirationalBlockCounts"),
  getPmjvkStatewiseGeotaggedBreakdown: withCaching(getPmjvkStatewiseGeotaggedBreakdown, "getPmjvkStatewiseGeotaggedBreakdown"),
  getPmjvkDistrictwiseGeotaggedBreakdown: withCaching(getPmjvkDistrictwiseGeotaggedBreakdown, "getPmjvkDistrictwiseGeotaggedBreakdown"),
  getPmjvkYearwiseUcStatus: withCaching(getPmjvkYearwiseUcStatus, "getPmjvkYearwiseUcStatus"),
  VALID_PMJVK_STATUSES,
};

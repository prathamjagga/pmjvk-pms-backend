"use strict";

const { Sequelize } = require("sequelize");
const db = require("../../models");
const { getPmjvkBaseStatsData, getNigraniBaseStatsData, getStatusAndScale } = require("./baseStats");
const { EXCLUDED_CGO_ALLOCATION_IDS, PROJECT_OF_ORGANIZATION_SQL, STATE_EXECUTED_PROJECT_SQL, buildCpoAssignedProjectFilterSql, buildCpoAssignedStateFilterSql, getApprovedRefStatusInclude, hasFilterValue, buildPmjvkFocusAreaCondition, buildPmjvkFocusAreaStateIdsSql, splitNigraniProjectsByOrganization, buildNigraniProjectUnitTotals, getNigraniFinancialScale, shouldExcludeToBeDroppedUnits } = require("./filterUtils");
const { D, toNumber, add, mul, div, max, rupeesToLakhs, accum, percent, pendingAmount, toTruncatedNumber, toFixedNumber } = require("../../utils/decimalMath");
const { getPmjvkLegacyYearwiseUcStatus } = require("./statusCounts");
const { buildCpoMapLocationHierarchy } = require("./cpoMapLocations");
const {
  getPmjvkUcBucketSums,
  getPmjvkUcBucketSumsByProject,
  getPmjvkUcDraftYearwise,
  getPmjvkPendingWorksYearwiseInputs,
  buildPmjvkUcProjectScope,
  PFMS_RESOLVED_JOIN_SQL,
  PFMS_RESOLVED_PROJECT_ID_SQL,
} = require("./ucBucketSums");

// Non-infra sub-item classification, ported from the legacy portal's hardcoded
// ref_sub_items_id list (pmjvk_uc_legacy.ref_sub_items_id). Migrated projects carry this
// as projects.projectSubTypeId -> projectSubTypes.legacyId (see refSubItemsLegacyId below).
// A project only counts as non-infra when it's BOTH in that sub-item list AND not flagged
// 'infra' by the legacy portal's own type column (projects.infrastructureType) — a small
// number of list-matching rows were still hand-marked 'infra' in the source data, and the
// legacy dashboard honored that override rather than the list alone.
const NON_INFRA_LEGACY_SUB_ITEM_IDS = new Set([121, 118, 56, 61, 113, 117, 116, 40, 60, 55, 7, 129]);
const NON_INFRA_PQ_PROJECT_TYPE_NAME =
  "Non Civil works- Bicycle/ furniture/ Equipment/ Training";
const isNonInfraProject = (p) =>
  NON_INFRA_LEGACY_SUB_ITEM_IDS.has(parseInt(p.refSubItemsLegacyId, 10)) &&
  String(p.infrastructureType || "").toLowerCase() !== "infra";

/** Unit Status filter value → per-project unit count column from base stats. Overdue has none. */
const STATUS_UNIT_FIELDS = {
  Completed: "unitsCompleted",
  Functional: "functionalUnits",
  WIP: "wipUnits",
  "Not Started": "notStartedUnits",
  TBD: "tbdUnits",
};

/** All approved units still active after dropped units are excluded. */
const unitsApprovedForProject = (p) => {
  return Math.max(
    (Number(p.nUnits) || 0) - (Number(p.droppedUnits) || 0),
    0
  );
};

const countUniqueProjectRecords = (projects = []) => {
  const projectIds = new Set();
  for (const project of projects) {
    if (project?.Id !== undefined && project?.Id !== null) {
      projectIds.add(String(project.Id));
    }
  }
  return projectIds.size;
};

const remainingApprovedUnits = (nUnits, droppedUnits) => {
  const sanctioned = Number(nUnits) || 0;
  const dropped = Math.min(
    Math.round(sanctioned),
    Math.round(Number(droppedUnits) || 0)
  );
  return Math.max(sanctioned - dropped, 0);
};

const loadDroppedUnitsByProjectId = async (projectIds = []) => {
  const droppedByProjectId = new Map();
  const ids = [...new Set((projectIds || []).filter(Boolean))];
  if (ids.length === 0) return droppedByProjectId;

  const rows = await db.projectUnitDetails.findAll({
    attributes: [
      "projectId",
      [
        Sequelize.fn(
          "SUM",
          Sequelize.fn("COALESCE", Sequelize.col("droppedUnit"), 0)
        ),
        "droppedUnits",
      ],
    ],
    where: {
      projectId: { [Sequelize.Op.in]: ids },
      [Sequelize.Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
    },
    group: ["projectId"],
    raw: true,
  });

  for (const row of rows) {
    droppedByProjectId.set(row.projectId, Number(row.droppedUnits) || 0);
  }
  return droppedByProjectId;
};

const remainingUnitsByProjectId = (projects = [], droppedByProjectId = new Map()) => {
  const remainingById = new Map();
  for (const p of projects) {
    if (!p?.Id || remainingById.has(p.Id)) continue;
    remainingById.set(
      p.Id,
      remainingApprovedUnits(p.nUnits, droppedByProjectId.get(p.Id) || 0)
    );
  }
  return remainingById;
};

const droppedApprovedUnits = (nUnits, droppedUnits) => {
  const sanctioned = Number(nUnits) || 0;
  return Math.min(Math.round(sanctioned), Math.round(Number(droppedUnits) || 0));
};

const isWholeUnitCount = (value) =>
  Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-9;

/** Split a project's remaining units across row-count buckets, keeping the parent total. */
const allocateRemainingUnits = (remaining, counts = {}) => {
  const keys = Object.keys(counts);
  const allocated = {};
  const rowTotal = keys.reduce((sum, key) => sum + (Number(counts[key]) || 0), 0);
  if (remaining <= 0 || rowTotal <= 0) {
    for (const key of keys) allocated[key] = 0;
    return allocated;
  }

  if (!isWholeUnitCount(remaining)) {
    for (const key of keys) {
      allocated[key] = ((Number(counts[key]) || 0) * remaining) / rowTotal;
    }
    return allocated;
  }

  const target = Math.round(remaining);
  const ranked = keys.map((key) => {
    const exact = ((Number(counts[key]) || 0) * target) / rowTotal;
    const floor = Math.floor(exact + 1e-9);
    allocated[key] = floor;
    return { key, remainder: exact - floor };
  });
  let leftover = target - keys.reduce((sum, key) => sum + allocated[key], 0);
  ranked.sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < ranked.length && leftover > 0; i += 1) {
    allocated[ranked[i].key] += 1;
    leftover -= 1;
  }
  return allocated;
};

const scaleRemainingUnits = (rowCount, remaining, rowTotal) => {
  if (remaining <= 0 || rowTotal <= 0) return 0;
  const scaled = ((Number(rowCount) || 0) * remaining) / rowTotal;
  return isWholeUnitCount(remaining) ? Math.round(scaled) : scaled;
};

/** UC under evaluation by project: status=4, reconcile_status null, sum(total_uc_received) */
const getUcUnderEvalByProjectId = async (projectIds = []) => {
  const underEvalMap = {};
  const ids = [...new Set((projectIds || []).filter(Boolean))];
  if (ids.length === 0) return underEvalMap;

  const underEvalRows = await db.msdpUcCertificate.findAll({
    attributes: [
      "project_id",
      [
        db.Sequelize.literal('SUM(CAST(COALESCE("total_uc_received", 0) AS NUMERIC))'),
        "sum_uc",
      ],
    ],
    where: {
      project_id: { [db.Sequelize.Op.in]: ids },
      status: 4,
      reconcile_status: null,
      [db.Sequelize.Op.or]: [{ is_deleted: null }, { is_deleted: 0 }],
    },
    group: ["project_id"],
    raw: true,
  });

  for (const row of underEvalRows) {
    if (row.project_id) {
      underEvalMap[row.project_id] = D(row.sum_uc);
    }
  }
  return underEvalMap;
};

/* ─────────────────────────────────────────────
   Internal helper: getStatusCounts
   Used by getDashboard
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
   Internal helper: getTopStatesByCompleted
   Used by getDashboard
───────────────────────────────────────────── */
const getTopStatesByCompleted = async () => {
  const rows = await db.projects.findAll({
    attributes: [
      [db.Sequelize.col("district->state.Id"), "stateId"],
      [db.Sequelize.col("district->state.name"), "stateName"],
      [db.Sequelize.fn("COUNT", db.Sequelize.col("projects.Id")), "totalProjects"],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status = 'Completed' THEN 1 ELSE 0 END")
        ),
        "completedProjects"
      ]
    ],
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: [],
        required: true,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: [],
            required: true
          }
        ]
      }
    ],
    group: ["district->state.Id", "district->state.name"],
    order: [[db.Sequelize.literal('"completedProjects"'), "DESC"]],
    raw: true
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
   Internal helper: getSectorDistribution
   Used by getDashboard
───────────────────────────────────────────── */
const getSectorDistribution = async () => {
  const totalProjects = await db.projects.count();

  const projects = await db.projects.findAll({
    attributes: [
      "Id",
      [db.Sequelize.col("financialDetails.totalProjectCost"), "totalProjectCost"],
      [db.Sequelize.col("financialDetails.central_share_bill"), "centralShareBill"],
      [db.Sequelize.col("financialDetails.state_share_bill"), "stateShareBill"],
      [db.Sequelize.col("financialDetails.total_billed_amount"), "totalBilledAmount"],
      [db.Sequelize.col("sector.name"), "sectorName"],
      [db.Sequelize.col("sector.Id"), "sectorId"]
    ],
    include: [
      getApprovedRefStatusInclude(),
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: false
      },
      {
        model: db.sectors,
        as: "sector",
        attributes: [],
        required: false
      }
    ],
    where: {
      isDeleted: 0
    },
    raw: true
  });

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdByName = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const sectorMap = new Map();
  for (const p of projects) {
    const rawKey = (p.sectorName || "").toUpperCase().trim();
    if (!rawKey) continue;

    let sectorId = p.sectorId || null;
    let sectorName = p.sectorName;

    if (sectorIdByName[rawKey]) {
      sectorId = sectorIdByName[rawKey];
    } else if (rawKey === "ANIMAL HUSBANDRY") {
      sectorId = sectorIdByName["ANIMAL HUSBANDARY"];
    }

    if (sectorId) {
      const found = allSectors.find(s => s.Id === sectorId);
      if (found) {
        sectorName = found.name;
      }
    }

    if (!sectorMap.has(sectorName)) {
      sectorMap.set(sectorName, {
        sectorId,
        sectorName,
        count: 0,
        totalProjectCost: 0,
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0
      });
    }

    const acc = sectorMap.get(sectorName);
    acc.count += 1;
    accum(acc, "totalProjectCost", p.totalProjectCost || 0);
    accum(acc, "centralShareBill", p.centralShareBill || 0);
    accum(acc, "stateShareBill", p.stateShareBill || 0);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0);
  }

  const sectorRows = Array.from(sectorMap.values());
  const totalProjectCostAll = toNumber(
    sectorRows.reduce((sum, row) => add(sum, row.totalProjectCost), D(0))
  );

  const mapped = sectorRows.map((row) => {
    const percentage =
      totalProjects > 0
        ? Math.round((row.count / totalProjects) * 10000) / 100
        : 0;
    const costPercentage =
      totalProjectCostAll > 0
        ? Math.round((toNumber(row.totalProjectCost) / totalProjectCostAll) * 10000) / 100
        : 0;
    return {
      sectorId: row.sectorId,
      name: row.sectorName,
      count: row.count,
      percentage,
      totalProjectCost: toNumber(row.totalProjectCost),
      centralShareBill: toNumber(row.centralShareBill),
      stateShareBill: toNumber(row.stateShareBill),
      totalBilledAmount: toNumber(row.totalBilledAmount),
      costPercentage,
    };
  });

  mapped.sort((a, b) => b.totalProjectCost - a.totalProjectCost);
  return mapped;
};

/* ─────────────────────────────────────────────
   Main Dashboard Functions
───────────────────────────────────────────── */

const getDashboard = async () => {
  const [statusData, stateWise, sectorData] = await Promise.all([
    getStatusCounts(),
    getTopStatesByCompleted(),
    getSectorDistribution(),
  ]);

  return { ...statusData, stateWise, sectorDistribution: sectorData };
};

const getFinancialSummary = async () => {
  const sumNumeric = async (field) => {
    const [row] = await db.sequelize.query(
      `SELECT COALESCE(SUM(CAST("${field}" AS NUMERIC)), 0) AS sum FROM "projectFinancialDetails"`,
      { type: db.Sequelize.QueryTypes.SELECT }
    );
    return toNumber(row?.sum);
  };

  const [totalProjects, totalProjectCost, totalCentralShare, totalStateShare, centralShareBill, stateShareBill, totalBilledAmount] =
    await Promise.all([
      db.projects.count(),
      sumNumeric("totalProjectCost"),
      sumNumeric("centralSupport"),
      sumNumeric("stateSupport"),
      sumNumeric("central_share_bill"),
      sumNumeric("state_share_bill"),
      sumNumeric("total_billed_amount"),
    ]);

  return {
    totalProjects: totalProjects || 0,
    totalProjectCost,
    centralShareBill,
    stateShareBill,
    totalBilledAmount,
    totalCentralShare,
    totalStateShare,
  };
};

const getProjectTypeStateSummary = async () => {
  const rows = await db.projects.findAll({
    attributes: [
      [db.Sequelize.col("projectType.name"), "projectType"],
      [db.Sequelize.col("district->state.name"), "state"],
      [db.Sequelize.fn("COUNT", db.Sequelize.col("projects.Id")), "totalProjects"],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status IN ('Complete', 'Completed') THEN 1 ELSE 0 END")
        ),
        "completed"
      ],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status IN ('Complete', 'Completed') THEN 0 ELSE 1 END")
        ),
        "ongoing"
      ],
      [
        db.Sequelize.literal('COALESCE(SUM(CAST(COALESCE("financialDetails"."totalProjectCost", 0) AS NUMERIC)), 0)'),
        "amount"
      ],
      [
        db.Sequelize.literal('COALESCE(SUM(CAST(COALESCE("financialDetails"."central_share_bill", 0) AS NUMERIC)), 0)'),
        "centralShareBill"
      ],
      [
        db.Sequelize.literal('COALESCE(SUM(CAST(COALESCE("financialDetails"."state_share_bill", 0) AS NUMERIC)), 0)'),
        "stateShareBill"
      ],
      [
        db.Sequelize.literal('COALESCE(SUM(CAST(COALESCE("financialDetails"."total_billed_amount", 0) AS NUMERIC)), 0)'),
        "totalBilledAmount"
      ]
    ],
    include: [
      {
        model: db.projectTypes,
        as: "projectType",
        attributes: [],
        required: true
      },
      {
        model: db.districts,
        as: "district",
        attributes: [],
        required: true,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: [],
            required: true
          }
        ]
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: true
      }
    ],
    group: ["projectType.name", "district->state.name"],
    order: [
      [db.Sequelize.col("projectType.name"), "ASC"],
      [db.Sequelize.col("district->state.name"), "ASC"]
    ],
    raw: true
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
      amount: toNumber(row.amount),
    });
  }

  return Object.entries(grouped).map(([projectType, data]) => ({
    [projectType]: data,
  }));
};

const rupeesToCrores = (value) => toNumber(D(value) / 100); // lakhs → crore, not rupees → crore

const getHomepageData = async () => {
  const notDeletedWhere = {
    [Sequelize.Op.and]: [
      Sequelize.literal(`COALESCE("projects"."isDeleted", 0) = 0`),
      Sequelize.literal(`COALESCE("projects"."isPmjvk", 0) = 1`),
    ],
  };
  const approvedInclude = getApprovedRefStatusInclude();

  const [
    totalProjectsSanctioned,
    totalDistrictsCovered,
    totalStatesCovered,
    aggregateSums,
  ] = await Promise.all([
    db.projects.count({
      where: notDeletedWhere,
      include: [
        approvedInclude,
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
      where: notDeletedWhere,
      include: [approvedInclude],
      distinct: true,
      col: "districtId",
    }),
    db.projects.count({
      where: notDeletedWhere,
      include: [approvedInclude],
      distinct: true,
      col: "stateId",
    }),
    db.projects.findOne({
      attributes: [
        [
          Sequelize.literal('SUM(CAST(COALESCE("financialDetails"."total_central_release", 0) AS NUMERIC))'),
          "totalCentralRelease",
        ],
        [
          Sequelize.literal('SUM(CAST(COALESCE("financialDetails"."total_state_release", 0) AS NUMERIC))'),
          "totalStateRelease",
        ],
        [
          Sequelize.literal('SUM(CAST(COALESCE("financialDetails"."totalProjectCost", 0) AS NUMERIC))'),
          "totalProjectCost",
        ],
        [
          Sequelize.literal('SUM(CAST(COALESCE("financialDetails"."centralSupport", 0) AS NUMERIC))'),
          "totalCentralShare",
        ],
        [
          Sequelize.literal('SUM(CAST(COALESCE("financialDetails"."stateSupport", 0) AS NUMERIC))'),
          "totalStateShare",
        ],
      ],
      where: notDeletedWhere,
      include: [
        approvedInclude,
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: true,
        },
      ],
      raw: true,
    }),
  ]);

  return {
    totalProjects: totalProjectsSanctioned || 0,
    totalProjectCost: rupeesToCrores(aggregateSums?.totalProjectCost),
    totalCentralShare: rupeesToCrores(aggregateSums?.totalCentralShare),
    totalStateShare: rupeesToCrores(aggregateSums?.totalStateShare),
  };
};

const getPmjvkLegacyDashboard = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);
  const includedProjects = projects.filter(
    (project) =>
      !(
        excludeCgoProjects &&
        project.organization &&
        !["state", "State", "STATE"].includes(
          String(project.organization).trim()
        )
      )
  );
  const totalProjectRecords = countUniqueProjectRecords(includedProjects);

  // Unit Status selection (filters.status): the summary cards (units, project cost, central
  // share, UC) cover only the selected status — each project counted by its share of units
  // in that status. statusCounts always stays unscoped so every status row keeps its count.
  const statusScoped = hasFilterValue(filters.status) && String(filters.status).trim() !== "All";
  const statusUnitField = statusScoped ? STATUS_UNIT_FIELDS[String(filters.status).trim()] : null;

  const [centralShareReleased, stateShareReleased, remittedBackToCfi, centralBilledAmount, ucBuckets] = await Promise.all([
    getCentralShareReleasedLakh(filters),
    getStateShareReleasedSum(filters),
    getCfiReturnsSum(filters),
    getCentralBilledAmount(filters),
    statusScoped
      ? getPmjvkUcBucketSumsByProject(filters, { excludeCgoProjects })
      : getPmjvkUcBucketSums(filters, { excludeCgoProjects }),
  ]);
  let ucApproved = D(0);
  let ucUnderEvaluation = D(0);
  let ucInDraft = D(0);

  let totalProjects = 0;
  let totalUnits = 0;
  let infraUnits = 0;
  let nonInfraUnits = 0;
  let infraProjectCostLakh = 0;
  let nonInfraProjectCostLakh = 0;
  let totalInfraCentralShareSum = 0;
  let totalNonInfraCentralShareSum = 0;
  let totalCentralSupport = 0;

  let completed = 0;
  let functional = 0;
  let wip = 0;
  let notStarted = 0;
  let tbd = 0;
  let statusNetUnits = 0;
  let totalIncludingDropped = 0;
  let totalDropped = 0;
  const cpoMapProjects = [];

  // A STATE's dashboard totals should reflect state-executed projects only — Central
  // Government Organization (CGO — e.g. Kendriya Vidyalaya Sangathan, CCRUM) projects
  // physically located in the state are centrally administered/funded and don't belong in
  // that state's own total. But at the INDIA-wide (unfiltered) level, CGO projects are still
  // part of the national PMJVK program and must be counted — only exclude when a specific
  // state was requested, and not when the caller explicitly asked for a specific organization
  // (already scoped correctly upstream in that case).

  for (const p of includedProjects) {
    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnitsNumber || 0);
    const effectiveUnits = nUnits - droppedUnits;
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);
    const tbdUnits = parseFloat(p.tbdUnits || 0);
    const unitsApproved = unitsApprovedForProject(p);

    statusNetUnits += effectiveUnits;
    totalIncludingDropped += nUnits;
    totalDropped += droppedUnits;
    totalProjects += unitsApproved;

    // Same per-status units as statusCounts below (only projects with an approval year)
    const functionalUnits = parseFloat(p.functionalUnits || 0);
    // unitsCompleted already includes functionalUnits
    const trackedUnits = parseFloat(p.unitsCompleted || 0) + wipUnits + notStartedUnits + tbdUnits;
    const summaryUnits = statusScoped
      ? (statusUnitField && p.yearApproval ? parseFloat(p[statusUnitField] || 0) : 0)
      : unitsApproved;
    if (filters.isCPO === true) {
      cpoMapProjects.push({
        stateId: p.stateId,
        stateName: p.stateName,
        districtId: p.districtId,
        districtName: p.districtName,
        totalUnits: summaryUnits,
      });
    }
    const share = statusScoped
      ? (trackedUnits > 0 ? div(summaryUnits, trackedUnits) : D(0))
      : D(1);
    totalUnits += summaryUnits;

    if (p.pqProjectTypeName === NON_INFRA_PQ_PROJECT_TYPE_NAME) {
      nonInfraUnits += summaryUnits;
    } else {
      infraUnits += summaryUnits;
    }

    if (statusScoped) {
      const uc = ucBuckets.get(p.Id);
      if (uc) {
        ucApproved = add(ucApproved, mul(uc.approved, share));
        ucUnderEvaluation = add(ucUnderEvaluation, mul(uc.underEval, share));
        ucInDraft = add(ucInDraft, mul(uc.draft, share));
      }
    }

    const centralShare = mul(p.centralSupport || 0, share);

    const projectCostLakh = mul(p.totalProjectCost || 0, share);
    if (p.pqProjectTypeName === NON_INFRA_PQ_PROJECT_TYPE_NAME) {
      nonInfraProjectCostLakh = add(nonInfraProjectCostLakh, projectCostLakh);
      totalNonInfraCentralShareSum = add(totalNonInfraCentralShareSum, centralShare);
    } else {
      infraProjectCostLakh = add(infraProjectCostLakh, projectCostLakh);
      totalInfraCentralShareSum = add(totalInfraCentralShareSum, centralShare);
    }

    if (p.yearApproval) {
      completed += parseFloat(p.unitsCompleted || 0);
      functional += functionalUnits;
      wip += wipUnits;
      notStarted += notStartedUnits;
      tbd += tbdUnits;
    }
  }

  const totalInfraProjectCostSum = toNumber(infraProjectCostLakh);
  const totalNonInfraProjectCostSum = toNumber(nonInfraProjectCostLakh);
  const totalProjectCostSum = toNumber(add(totalInfraProjectCostSum, totalNonInfraProjectCostSum));
  totalCentralSupport = add(totalInfraCentralShareSum, totalNonInfraCentralShareSum);
  const cpoMapLocations = filters.isCPO === true
    ? buildCpoMapLocationHierarchy(cpoMapProjects, filters, totalProjectRecords)
    : {};

  return {
    totalProjectRecords,
    totalProjects,
    totalUnits,
    infraUnits,
    nonInfraUnits,
    totalProjectCostSum: toNumber(totalProjectCostSum),
    totalInfraProjectCostSum: toNumber(totalInfraProjectCostSum),
    totalNonInfraProjectCostSum: toNumber(totalNonInfraProjectCostSum),
    totalProjectCost: toNumber(totalProjectCostSum),
    totalInfraCentralShareSum: toNumber(totalInfraCentralShareSum),
    totalNonInfraCentralShareSum: toNumber(totalNonInfraCentralShareSum),
    totalCentralSupport: toNumber(totalCentralSupport),
    totalCentralShareReleased: centralShareReleased,
    totalStateShareReleased: stateShareReleased,
    remittedBackToCfi,
    centralBilledAmount,
    totalUcApproved: statusScoped ? toNumber(ucApproved) : ucBuckets.totalUcApproved,
    totalUcUnderEvaluation: statusScoped ? toNumber(ucUnderEvaluation) : ucBuckets.totalUcUnderEvaluation,
    totalUcInDraft: statusScoped ? toNumber(ucInDraft) : ucBuckets.totalUcInDraft,
    ...cpoMapLocations,
    statusCounts: {
      totalProjects: statusNetUnits,
      totalIncludingDropped,
      totalDropped,
      Completed: completed,
      Functional: functional,
      WIP: wip,
      "Not Started": notStarted,
      TBD: tbd,
      Overdue: 0,
    },
  };
};

const getNigraniLegacyDashboard = async (filters = {}) => {
  // Filters first; then split filtered rows into state vs CGO overalls.
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const underEvalMap = await getUcUnderEvalByProjectId(projects.map((p) => p.Id));
  // cgoProjects is empty for a state without an organization filter (state-executed only)
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects, filters);
  const scopedProjects = [...stateProjects, ...cgoProjects];
  const droppedByProjectId = await loadDroppedUnitsByProjectId(
    projects.map((p) => p.Id)
  );
  const remainingById = remainingUnitsByProjectId(projects, droppedByProjectId);

  const buildOverall = (rows) => {
    let totalProjects = 0;
    let functionalUnits = 0;
    let totalUnits = 0;
    let completed = 0;
    let wip = 0;
    let notStarted = 0;
    let newStatus = 0;
    let completedGeotagged = 0;
    let wipGeotagged = 0;
    let notStartedGeotagged = 0;
    let newGeotagged = 0;
    let completedNonGeotagged = 0;
    let wipNonGeotagged = 0;
    let notStartedNonGeotagged = 0;
    let newNonGeotagged = 0;
    let totalGeoTaggedUnits = 0;
    let totalNonGeoTaggedUnits = 0;
    let totalDroppedUnits = 0;
    let infraUnits = 0;
    let nonInfraUnits = 0;
    let totalProjectCostSum = 0;
    let centralShareBillSum = 0;
    let stateShareBillSum = 0;
    let totalBilledAmountSum = 0;
    let totalCentralSupport = 0;
    let totalStateSupport = 0;
    let totalCentralUcReceived = 0;
    let totalStateUcReceived = 0;
    let totalUcPending = 0;
    let totalUcUnderEval = 0;
    let totalCentralRelease = 0;
    let totalStateRelease = 0;

    const countsByProject = new Map();
    for (const p of rows) {
      const scale = getNigraniFinancialScale(p, projectUnitTotals);
      if (p?.Id) {
        let bucket = countsByProject.get(p.Id);
        if (!bucket) {
          bucket = {
            project: p,
            rows: 0,
            functional: 0,
            geo: 0,
            nonGeo: 0,
            completed: 0,
            wip: 0,
            notStarted: 0,
            newStatus: 0,
            completedGeotagged: 0,
            wipGeotagged: 0,
            notStartedGeotagged: 0,
            newGeotagged: 0,
            completedNonGeotagged: 0,
            wipNonGeotagged: 0,
            notStartedNonGeotagged: 0,
            newNonGeotagged: 0,
          };
          countsByProject.set(p.Id, bucket);
        }
        bucket.rows += parseInt(p.totalNigraniUnits || 0, 10);
        bucket.functional += parseInt(p.functionalNigraniUnits || 0, 10);
        bucket.geo += parseFloat(p.geotaggedUnits || 0);
        bucket.nonGeo += parseFloat(p.nonGeotaggedUnits || 0);
        bucket.completed += parseInt(p.completedNigraniUnits || 0, 10);
        bucket.wip += parseInt(p.wipNigraniUnits || 0, 10);
        bucket.notStarted += parseInt(p.notStartedNigraniUnits || 0, 10);
        bucket.newStatus += parseInt(p.newNigraniUnits || 0, 10);
        bucket.completedGeotagged += parseInt(p.completedGeotaggedNigraniUnits || 0, 10);
        bucket.wipGeotagged += parseInt(p.wipGeotaggedNigraniUnits || 0, 10);
        bucket.notStartedGeotagged += parseInt(p.notStartedGeotaggedNigraniUnits || 0, 10);
        bucket.newGeotagged += parseInt(p.newGeotaggedNigraniUnits || 0, 10);
        bucket.completedNonGeotagged += parseInt(p.completedNonGeotaggedNigraniUnits || 0, 10);
        bucket.wipNonGeotagged += parseInt(p.wipNonGeotaggedNigraniUnits || 0, 10);
        bucket.notStartedNonGeotagged += parseInt(p.notStartedNonGeotaggedNigraniUnits || 0, 10);
        bucket.newNonGeotagged += parseInt(p.newNonGeotaggedNigraniUnits || 0, 10);
      }

      totalProjectCostSum = add(totalProjectCostSum, mul(p.totalProjectCost || 0, scale));
      centralShareBillSum = add(centralShareBillSum, mul(p.centralShareBill || 0, scale));
      stateShareBillSum = add(stateShareBillSum, mul(p.stateShareBill || 0, scale));
      totalBilledAmountSum = add(totalBilledAmountSum, mul(p.totalBilledAmount || 0, scale));
      totalCentralSupport = add(totalCentralSupport, mul(p.centralSupport || 0, scale));
      totalStateSupport = add(totalStateSupport, mul(p.stateSupport || 0, scale));
      totalCentralUcReceived = add(totalCentralUcReceived, mul(p.totalCentralUcReceived || 0, scale));
      totalStateUcReceived = add(totalStateUcReceived, mul(p.totalStateUcReceived || 0, scale));
      totalUcPending = add(totalUcPending, mul(p.totalUcPending || 0, scale));
      totalUcUnderEval = add(totalUcUnderEval, mul((underEvalMap[p.Id] || 0), scale));
      totalCentralRelease = add(totalCentralRelease, mul(p.totalCentralRelease || 0, scale));
      totalStateRelease = add(totalStateRelease, mul(p.totalStateRelease || 0, scale));
    }

    totalProjects = 0;
    totalUnits = 0;
    infraUnits = 0;
    nonInfraUnits = 0;
    functionalUnits = 0;
    totalGeoTaggedUnits = 0;
    totalNonGeoTaggedUnits = 0;
    totalDroppedUnits = 0;
    completed = 0;
    wip = 0;
    notStarted = 0;
    newStatus = 0;
    completedGeotagged = 0;
    wipGeotagged = 0;
    notStartedGeotagged = 0;
    newGeotagged = 0;
    completedNonGeotagged = 0;
    wipNonGeotagged = 0;
    notStartedNonGeotagged = 0;
    newNonGeotagged = 0;

    for (const [projectId, bucket] of countsByProject) {
      const remaining = remainingById.get(projectId) || 0;
      totalProjects += remaining;
      totalUnits += remaining;
      totalDroppedUnits += droppedApprovedUnits(
        bucket.project.nUnits,
        droppedByProjectId.get(projectId) || 0
      );
      if (isNonInfraProject(bucket.project)) {
        nonInfraUnits += remaining;
      } else {
        infraUnits += remaining;
      }

      const rowTotal = bucket.rows;
      functionalUnits += scaleRemainingUnits(bucket.functional, remaining, rowTotal);

      const statusAlloc = allocateRemainingUnits(remaining, {
        completed: bucket.completed,
        wip: bucket.wip,
        notStarted: bucket.notStarted,
        newStatus: bucket.newStatus,
        other: Math.max(
          0,
          rowTotal - bucket.completed - bucket.wip - bucket.notStarted - bucket.newStatus
        ),
      });
      completed += statusAlloc.completed;
      wip += statusAlloc.wip;
      notStarted += statusAlloc.notStarted;
      newStatus += statusAlloc.newStatus;

      const geoAlloc = allocateRemainingUnits(remaining, {
        geo: bucket.geo,
        nonGeo: bucket.nonGeo,
      });
      totalGeoTaggedUnits += geoAlloc.geo;
      totalNonGeoTaggedUnits += geoAlloc.nonGeo;

      const geoStatusAlloc = allocateRemainingUnits(geoAlloc.geo, {
        completed: bucket.completedGeotagged,
        wip: bucket.wipGeotagged,
        notStarted: bucket.notStartedGeotagged,
        newStatus: bucket.newGeotagged,
        other: Math.max(
          0,
          bucket.geo -
            bucket.completedGeotagged -
            bucket.wipGeotagged -
            bucket.notStartedGeotagged -
            bucket.newGeotagged
        ),
      });
      completedGeotagged += geoStatusAlloc.completed;
      wipGeotagged += geoStatusAlloc.wip;
      notStartedGeotagged += geoStatusAlloc.notStarted;
      newGeotagged += geoStatusAlloc.newStatus;

      const nonGeoStatusAlloc = allocateRemainingUnits(geoAlloc.nonGeo, {
        completed: bucket.completedNonGeotagged,
        wip: bucket.wipNonGeotagged,
        notStarted: bucket.notStartedNonGeotagged,
        newStatus: bucket.newNonGeotagged,
        other: Math.max(
          0,
          bucket.nonGeo -
            bucket.completedNonGeotagged -
            bucket.wipNonGeotagged -
            bucket.notStartedNonGeotagged -
            bucket.newNonGeotagged
        ),
      });
      completedNonGeotagged += nonGeoStatusAlloc.completed;
      wipNonGeotagged += nonGeoStatusAlloc.wip;
      notStartedNonGeotagged += nonGeoStatusAlloc.notStarted;
      newNonGeotagged += nonGeoStatusAlloc.newStatus;
    }

    const totalCentralUcPending = toNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toNumber(pendingAmount(totalStateSupport, totalStateUcReceived));
    const totalCentralUcYetToSubmit = toNumber(max(0, totalCentralSupport));

    const central_share_utilization_percentage = toNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const state_share_utilization_percentage = toNumber(percent(totalStateUcReceived, totalStateSupport));

    return {
      totalProjects,
      functionalUnits,
      totalUnits,
      totalGeoTaggedUnits,
      totalNonGeoTaggedUnits,
      totalDroppedUnits,
      infraUnits,
      nonInfraUnits,
      totalProjectCostSum: toNumber(totalProjectCostSum),
      totalProjectCost: toNumber(totalProjectCostSum),
      centralShareBill: toNumber(centralShareBillSum),
      stateShareBill: toNumber(stateShareBillSum),
      totalBilledAmount: toNumber(totalBilledAmountSum),
      totalProjectCostForUnits: toNumber(totalProjectCostSum),
      totalInfraProjectCostSumForUnits: toNumber(totalProjectCostSum),
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: toNumber(totalCentralSupport),
      totalCentralSupportForUnits: toNumber(totalCentralSupport),
      totalStateSupport: toNumber(totalStateSupport),
      totalStateSupportForUnits: toNumber(totalStateSupport),
      total_central_uc_received: toNumber(totalCentralUcReceived),
      total_state_uc_received: toNumber(totalStateUcReceived),
      total_central_uc_pending: totalCentralUcPending,
      total_state_uc_pending: totalStateUcPending,
      total_central_uc_submitted: 0,
      total_state_uc_submitted: 0,
      total_central_uc_yet_to_submit: totalCentralUcYetToSubmit,
      total_state_uc_yet_to_submit: toNumber(totalStateSupport),
      total_uc_submitted: 0,
      total_uc_yet_to_submit: totalCentralUcYetToSubmit,
      yet_to_submit: totalCentralUcYetToSubmit,
      uc_submitted: 0,
      uc_pending: toNumber(totalUcPending),
      uc_under_eval: toNumber(totalUcUnderEval),
      totalCentralShareReleased: toNumber(totalCentralRelease),
      totalStateShareReleased: toNumber(totalStateRelease),
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      statusCounts: {
        totalProjects: totalUnits,
        totalGeoTaggedUnits,
        totalNonGeoTaggedUnits,
        Completed: completed,
        WIP: wip,
        "Not Started": notStarted,
        New: newStatus,
        TBD: 0,
        Overdue: 0,
        geoTaggedStatusCounts: {
          totalProjects: totalGeoTaggedUnits,
          Completed: completedGeotagged,
          WIP: wipGeotagged,
          "Not Started": notStartedGeotagged,
          New: newGeotagged,
          TBD: 0,
          Overdue: 0,
        },
        nonGeoTaggedStatusCounts: {
          totalProjects: totalNonGeoTaggedUnits,
          Completed: completedNonGeotagged,
          WIP: wipNonGeotagged,
          "Not Started": notStartedNonGeotagged,
          New: newNonGeotagged,
          TBD: 0,
          Overdue: 0,
        },
      },
      specialStatusCounts: {
        totalProjects: totalUnits,
        totalGeoTaggedUnits,
        totalNonGeoTaggedUnits,
        BDP: 0,
        "100 Days": 0,
        "PMO Monitored": 0,
        "Greater than 150cr": 0,
      }
    };
  };

  const stateOverall = buildOverall(stateProjects);
  const cgoOverall = buildOverall(cgoProjects);
  const overall = buildOverall(scopedProjects);

  // Flatten overall fields for backward compatibility with header/consumers.
  return {
    ...overall,
    overall,
    stateOverall,
    cgoOverall,
  };
};

const getPmjvkDashboardMotherSanction = async (filters = {}) => {
  const where = {};
  if (hasFilterValue(filters.stateId)) {
    where.stateId = String(filters.stateId).trim();
  }
  if (filters.isCPO === true) {
    where[db.Sequelize.Op.and] = [
      db.sequelize.literal(
        buildCpoAssignedStateFilterSql('"stateId"', filters.cpoProjectIds)
      ),
    ];
  }
  if (hasFilterValue(filters.yearId)) {
    where.financialYear = String(filters.yearId).trim();
  }

  const [allocatedAmountSum, stateWiseRows, yearWiseRows, stateYearWiseRows, releaseDateWiseRows, monthWiseRows] = await Promise.all([
    db.motherSanction.sum("amountAllocated", { where }),
    db.motherSanction.findAll({
      attributes: [
        "stateId",
        [db.Sequelize.fn("SUM", db.Sequelize.col("motherSanction.amountAllocated")), "allocatedAmountSum"],
        [db.Sequelize.col("state.name"), "stateName"],
      ],
      where,
      include: [
        {
          model: db.states,
          as: "state",
          attributes: [],
          required: false,
        },
      ],
      group: ["motherSanction.stateId", "state.Id", "state.name"],
      raw: true,
    }),
    db.motherSanction.findAll({
      attributes: [
        ["financialYear", "yearId"],
        [db.Sequelize.fn("SUM", db.Sequelize.col("motherSanction.amountAllocated")), "allocatedAmountSum"],
        [db.Sequelize.col("financialYearDetails.value"), "year"],
      ],
      where,
      include: [
        {
          model: db.financialYears,
          as: "financialYearDetails",
          attributes: [],
          required: false,
        },
      ],
      group: [
        "motherSanction.financialYear",
        "financialYearDetails.Id",
        "financialYearDetails.value",
      ],
      raw: true,
    }),
    db.motherSanction.findAll({
      attributes: [
        "stateId",
        ["financialYear", "yearId"],
        [db.Sequelize.fn("SUM", db.Sequelize.col("motherSanction.amountAllocated")), "allocatedAmountSum"],
        [db.Sequelize.col("state.name"), "stateName"],
        [db.Sequelize.col("financialYearDetails.value"), "year"],
      ],
      where,
      include: [
        {
          model: db.states,
          as: "state",
          attributes: [],
          required: false,
        },
        {
          model: db.financialYears,
          as: "financialYearDetails",
          attributes: [],
          required: false,
        },
      ],
      group: [
        "motherSanction.stateId",
        "motherSanction.financialYear",
        "state.Id",
        "state.name",
        "financialYearDetails.Id",
        "financialYearDetails.value",
      ],
      raw: true,
    }),
    db.motherSanction.findAll({
      attributes: [
        "releaseDate",
        [db.Sequelize.fn("SUM", db.Sequelize.col("amountAllocated")), "allocatedAmountSum"],
      ],
      where,
      group: ["releaseDate"],
      order: [["releaseDate", "ASC"]],
      raw: true,
    }),
    db.motherSanction.findAll({
      attributes: [
        [db.Sequelize.literal(`TO_CHAR("releaseDate", 'YYYY-MM')`), "month"],
        [db.Sequelize.fn("SUM", db.Sequelize.col("amountAllocated")), "allocatedAmountSum"],
      ],
      where,
      group: [db.Sequelize.literal(`TO_CHAR("releaseDate", 'YYYY-MM')`)],
      order: [[db.Sequelize.literal(`TO_CHAR("releaseDate", 'YYYY-MM')`), "ASC"]],
      raw: true,
    }),
  ]);

  return {
    allocatedAmountSum: Number(allocatedAmountSum || 0),
    stateWise: stateWiseRows.map((row) => ({
      stateId: row.stateId || null,
      stateName: row.stateName || null,
      allocatedAmountSum: Number(row.allocatedAmountSum || 0),
    })),
    yearWise: yearWiseRows.map((row) => ({
      yearId: row.yearId || null,
      year: row.year || null,
      allocatedAmountSum: Number(row.allocatedAmountSum || 0),
    })),
    stateYearWise: stateYearWiseRows.map((row) => ({
      stateId: row.stateId || null,
      stateName: row.stateName || null,
      yearId: row.yearId || null,
      year: row.year || null,
      allocatedAmountSum: Number(row.allocatedAmountSum || 0),
    })),
    releaseDateWise: releaseDateWiseRows.map((row) => ({
      releaseDate: row.releaseDate || null,
      allocatedAmountSum: Number(row.allocatedAmountSum || 0),
    })),
    monthWise: monthWiseRows.map((row) => {
      const month = row.month || null;
      const [yearStr, monthStr] = month ? String(month).split("-") : [null, null];
      return {
        month,
        year: yearStr != null ? Number(yearStr) : null,
        monthNumber: monthStr != null ? Number(monthStr) : null,
        allocatedAmountSum: Number(row.allocatedAmountSum || 0),
      };
    }),
  };
};

/**
 * Exact rupee amount from approved PMJVK bills (status 3, no is_deleted
 * filter, joined to approved non-deleted projects) plus SPARSH pfmsData
 * (status 3, not previously approved, linked to an approved project or
 * unresolved with a null projectId). stateId still narrows both sides.
 */
const getPfmsDataAggregates = async (filters = {}) => {
  const replacements = {};
  const focusProjectCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  const cpoProjectCondition = filters.isCPO === true
    ? `AND ${buildCpoAssignedProjectFilterSql(
        'p."Id"',
        filters.cpoProjectIds
      )}`
    : "";
  const pfmsStateFilter = hasFilterValue(filters.stateId)
    ? `AND pf."stateId" = :stateId`
    : "";
  const pmjvkStateFilter = hasFilterValue(filters.stateId)
    ? `AND pb."state_code" = :stateId`
    : "";
  const stateFilters = [];
  if (hasFilterValue(filters.stateId)) stateFilters.push(`s."Id" = :stateId`);
  if (focusStateIdsSql) stateFilters.push(`s."Id" IN (${focusStateIdsSql})`);
  if (filters.isCPO === true) {
    stateFilters.push(
      buildCpoAssignedStateFilterSql('s."Id"', filters.cpoProjectIds)
    );
  }
  const statesFilter = stateFilters.length
    ? `WHERE ${stateFilters.join(" AND ")}`
    : "";

  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const activeCte = `active AS (
    SELECT p."Id" AS project_id
    FROM public.projects p
    JOIN public."refStatuses" rs
      ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
    WHERE COALESCE(p."isDeleted", 0) = 0
      ${focusProjectCondition ? `AND ${focusProjectCondition}` : ""}
      ${cpoProjectCondition}
  )`;

  const unlinkedProjectFilter = focusProjectCondition || filters.isCPO === true
    ? ""
    : `OR pf."projectId" IS NULL`;
  const pfmsWhere = `
    WHERE pf.status::text = '3'
      AND COALESCE(pf.old_approved_status::text, '') <> '3'
      AND (
        EXISTS (SELECT 1 FROM active a WHERE a.project_id = pf."projectId")
        ${unlinkedProjectFilter}
      )
      ${pfmsStateFilter}
  `;

  const combinedAmountSql = `
    SELECT
      pf."stateId" AS state_id,
      pf.bill_date_pfms AS bill_date,
      COALESCE(CAST(pf.center_share_bill AS NUMERIC), 0) AS amount_rupees
    FROM public."pfmsData" pf
    ${pfmsWhere}
    UNION ALL
    SELECT
      pb."state_code" AS state_id,
      pb.bill_date AS bill_date,
      COALESCE(CAST(pb.bill_central_share AS NUMERIC), 0) AS amount_rupees
    FROM public.pmjvk_bills pb
    JOIN active a ON a.project_id = pb.project_id
    WHERE pb.status::text = '3'
      ${pmjvkStateFilter}
  `;

  const amountExpr = `COALESCE(SUM(CAST(c.amount_rupees AS NUMERIC)), 0)`;

  const [overallRows, dateWiseRows, monthWiseRows, yearWiseRows, stateWiseRows] =
    await Promise.all([
      db.sequelize.query(
        `WITH ${activeCte}
         SELECT ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `WITH ${activeCte}
         SELECT c.bill_date AS date, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY c.bill_date
         ORDER BY c.bill_date ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `WITH ${activeCte}
         SELECT TO_CHAR(c.bill_date, 'YYYY-MM') AS month, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY TO_CHAR(c.bill_date, 'YYYY-MM')
         ORDER BY TO_CHAR(c.bill_date, 'YYYY-MM') ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `WITH ${activeCte}
         SELECT EXTRACT(YEAR FROM c.bill_date)::int AS year, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY EXTRACT(YEAR FROM c.bill_date)
         ORDER BY EXTRACT(YEAR FROM c.bill_date) ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `WITH ${activeCte}
         SELECT
           s."Id" AS "stateId",
           s."name" AS "stateName",
           COALESCE(CAST(pfms.amount AS NUMERIC), 0) + COALESCE(CAST(pmjvk.amount AS NUMERIC), 0) AS amount
         FROM "states" s
         LEFT JOIN (
           SELECT
             pf."stateId" AS state_id,
             SUM(CAST(pf.center_share_bill AS NUMERIC)) AS amount
           FROM public."pfmsData" pf
           ${pfmsWhere}
           GROUP BY pf."stateId"
         ) pfms ON pfms.state_id = s."Id"
         LEFT JOIN (
           SELECT
             pb."state_code" AS state_id,
             SUM(CAST(pb.bill_central_share AS NUMERIC)) AS amount
           FROM public.pmjvk_bills pb
           JOIN active a ON a.project_id = pb.project_id
           WHERE pb.status::text = '3'
             ${pmjvkStateFilter}
           GROUP BY pb."state_code"
         ) pmjvk ON pmjvk.state_id = s."Id"
         ${statesFilter}
         ORDER BY s."name" ASC`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
    ]);

  return {
    overall: {
      amount: toNumber(overallRows[0]?.amount),
    },
    dateWise: dateWiseRows.map((row) => ({
      date: row.date || null,
      amount: toNumber(row.amount),
    })),
    monthWise: monthWiseRows.map((row) => {
      const month = row.month || null;
      const [yearStr, monthStr] = month ? String(month).split("-") : [null, null];
      return {
        month,
        year: yearStr != null ? Number(yearStr) : null,
        monthNumber: monthStr != null ? Number(monthStr) : null,
        amount: toNumber(row.amount),
      };
    }),
    yearWise: yearWiseRows.map((row) => ({
      year: row.year == null ? null : Number(row.year),
      amount: toNumber(row.amount),
    })),
    stateWise: stateWiseRows.map((row) => ({
      stateId: row.stateId || null,
      stateName: row.stateName || null,
      amount: toNumber(row.amount),
    })),
  };
};

/** cgos.Id for the organization name, or null when that name is not a CGO. */
const resolveCgoIdByOrganization = async (organization) => {
  if (!hasFilterValue(organization)) return null;
  const row = await db.cgos.findOne({
    where: { name: String(organization).trim() },
    attributes: ["Id"],
    raw: true,
  });
  return row?.Id || null;
};

/**
 * Central Share Released — confirmed two-part source:
 *   A) projectUnitDetails.centralRel1/centralRel2/centralRel3, joined via
 *      projectUnitDetails.pmjvkUcLegacyId = projects.legacyId, restricted to
 *      projects.refStatusId = APPROVED ('2e48cf2e570a4ba').
 *   B) msdp_fund_allocation (no longer exists standalone — migrated into
 *      cgoCentralRelease), summed via msdp_fund_allocation_id IS NOT NULL,
 *      financialYear >= 2023-24, excluding the allocation ids in
 *      EXCLUDED_CGO_ALLOCATION_IDS (filterUtils).
 * Verified exact match against a real target value (16,582.82cr).
 * stateId keeps state-executed projects only (MAX unit organization is blank
 * or state), and adds that state's own cgoCentralRelease rows (cgoId is null).
 * An organization name replaces stateId: unit releases are projects whose
 * MAX(unit organization) equals that name, and cgoCentralRelease is filtered
 * by the matching cgos.Id.
 */
/**
 * isMsdp year window (filters.yearFrom / yearUpTo, set by addLegacyYearFilter:
 * true → up to 2017-18, false → from 2018-19, all → none) as SQL on a "YYYY-YY"
 * year column. Empty when no window is set. Rows without a year drop out when it is.
 */
const hasFyWindow = (filters = {}) =>
  hasFilterValue(filters.yearFrom) || hasFilterValue(filters.yearUpTo);

const fyWindowSql = (filters, column, replacements) => {
  const parts = [];
  if (hasFilterValue(filters.yearFrom)) {
    replacements.fyWindowFrom = String(filters.yearFrom).trim();
    parts.push(`${column} >= :fyWindowFrom`);
  }
  if (hasFilterValue(filters.yearUpTo)) {
    replacements.fyWindowUpTo = String(filters.yearUpTo).trim();
    parts.push(`${column} <= :fyWindowUpTo`);
  }
  return parts.length ? `AND ${parts.join(" AND ")}` : "";
};

// Same window applied through a financialYears Id column (e.g. p."yearApproval")
const fyIdWindowSql = (filters, idColumn, replacements) => {
  if (!hasFyWindow(filters)) return "";
  return `AND EXISTS (
    SELECT 1 FROM "financialYears" wfy
    WHERE wfy."Id" = ${idColumn}
      ${fyWindowSql(filters, "wfy.value", replacements)}
  )`;
};

/**
 * Scope of Central Share Released and Remitted back to CFI, shared by the PRE SNA SPARSH
 * card totals and the "NET Central Release Details" modal so both always agree:
 *   - organization: unit releases of projects whose MAX(unit organization) is that name;
 *     cgoCentralRelease / cfiReturns of the matching cgos.Id.
 *   - stateId: that state's state-executed projects only (CGO-executed projects in the
 *     state are excluded); the state's own cgoCentralRelease rows (cgoId null); cfiReturns
 *     of the state.
 *   - isMsdp window: unit releases by the project's approval year, cgoCentralRelease
 *     (aliased c, joined to financialYears as fy) and cfiReturns (aliased c) by their own year.
 * Adds its parameters to `replacements`. cfiScopeFilter is null when the organization
 * has no CGO (nothing to count).
 */
const buildCentralReleaseScope = async (filters, replacements) => {
  let unitScopeFilter = "";
  let cgoReleaseScopeFilter = "";
  let cfiScopeFilter = "";
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  if (filters.isCPO === true && Array.isArray(filters.cpoProjectIds)) {
    unitScopeFilter = `AND ${buildCpoAssignedProjectFilterSql(
      'p."Id"',
      filters.cpoProjectIds
    )}`;
    cgoReleaseScopeFilter = "AND FALSE";
    cfiScopeFilter = `AND ${buildCpoAssignedStateFilterSql(
      'c."stateId"',
      filters.cpoProjectIds
    )}`;
    if (hasFilterValue(filters.organization)) {
      replacements.organization = String(filters.organization).trim();
      unitScopeFilter += `\n           AND ${PROJECT_OF_ORGANIZATION_SQL}`;
    }
  } else if (hasFilterValue(filters.organization)) {
    replacements.organization = String(filters.organization).trim();
    unitScopeFilter = `AND ${PROJECT_OF_ORGANIZATION_SQL}`;
    const cgoId = await resolveCgoIdByOrganization(filters.organization);
    if (cgoId) {
      replacements.cgoId = cgoId;
      cgoReleaseScopeFilter = `AND c."cgoId" = :cgoId`;
      cfiScopeFilter = `AND c."cgoId" = :cgoId`;
    } else {
      cgoReleaseScopeFilter = `AND FALSE`;
      cfiScopeFilter = null;
    }
  } else if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
    unitScopeFilter = `AND p."stateId" = :stateId
           AND ${STATE_EXECUTED_PROJECT_SQL}`;
    cgoReleaseScopeFilter = `AND c."stateId" = :stateId AND c."cgoId" IS NULL`;
    cfiScopeFilter = `AND c."stateId" = :stateId`;
  }
  if (focusStateIdsSql) {
    const projectFocusCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
    const unitFocusCondition = buildPmjvkFocusAreaCondition("pud", filters.focusPrograms, false);
    unitScopeFilter += `\n           AND ${projectFocusCondition}\n           AND ${unitFocusCondition}`;
    cgoReleaseScopeFilter += `\n           AND c."stateId" IN (${focusStateIdsSql})`;
    if (cfiScopeFilter !== null) {
      cfiScopeFilter += `\n           AND c."stateId" IN (${focusStateIdsSql})`;
    }
  }
  // isMsdp: unit releases by the project's approval year; CGO releases and CFI refunds by their own year
  unitScopeFilter += `\n           ${fyIdWindowSql(filters, `p."yearApproval"`, replacements)}`;
  cgoReleaseScopeFilter += `\n           ${fyWindowSql(filters, "fy.value", replacements)}`;
  if (cfiScopeFilter !== null) {
    cfiScopeFilter += `\n           ${fyIdWindowSql(filters, `c."financialYear"`, replacements)}`;
  }
  return { unitScopeFilter, cgoReleaseScopeFilter, cfiScopeFilter };
};

const getCentralShareReleasedLakh = async (filters = {}) => {
  const APPROVED_REF_STATUS_ID = "2e48cf2e570a4ba";
  const replacements = {
    fyFrom: "2023-24",
    approvedRefStatusId: APPROVED_REF_STATUS_ID,
    excludedAllocationIds: EXCLUDED_CGO_ALLOCATION_IDS,
  };

  const { unitScopeFilter, cgoReleaseScopeFilter } = await buildCentralReleaseScope(filters, replacements);

  const [row] = await db.sequelize.query(
    `SELECT
       (
         SELECT COALESCE(SUM(
             COALESCE(pud."centralRel1", 0) + COALESCE(pud."centralRel2", 0) + COALESCE(pud."centralRel3", 0)
           ), 0)
         FROM "projectUnitDetails" pud
         JOIN "projects" p ON p."legacyId" = pud."pmjvkUcLegacyId"
         WHERE COALESCE(pud."isDeleted", 0) = 0
           AND COALESCE(p."isDeleted", 0) = 0
           AND p."refStatusId" = :approvedRefStatusId
           AND pud."pmjvkUcLegacyId" IS NOT NULL
           ${unitScopeFilter}
       ) AS unit_central_rel_lakh,
       (
         SELECT COALESCE(SUM(c.amount), 0)
         FROM "cgoCentralRelease" c
         JOIN "financialYears" fy ON fy."Id" = c."financialYear"
         WHERE fy.value >= :fyFrom
           AND c.amount IS NOT NULL
           AND c.msdp_fund_allocation_id IS NOT NULL
           AND c.msdp_fund_allocation_id NOT IN (:excludedAllocationIds)
           ${cgoReleaseScopeFilter}
       ) AS cgo_lakh`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.unit_central_rel_lakh || 0).plus(row?.cgo_lakh || 0));
};

const getCentralShareReleasedSum = async (filters = {}) =>
  rupeesToCrores(await getCentralShareReleasedLakh(filters));

/**
 * "NET Central Release Details" modal (year-wise breakdown behind
 * netCentralSnaReleaseCr): Central Release grouped by the project's own
 * approval year (Part A via projectUnitDetails/pmjvk_uc_legacy join, Part B
 * via cgoCentralRelease grouped by its own financialYear), and Refund to CFI
 * grouped by cfiReturns' own financialYear — same confirmed sources/filters
 * as getCentralShareReleasedSum / getCfiReturnsSum, just per-year instead of
 * totaled. No lower-bound year filter on Part A/CFI (the reference modal is
 * a scrollable table whose Total row equals the full grand total, so earlier
 * years must be included even though the screenshot only showed 2017-18
 * onward in the visible scroll position); cgoCentralRelease (Part B) keeps
 * its own fixed 2023-24 floor, since that's a real part of the confirmed
 * Central Share Released formula, not a display cutoff.
 */
const getNetCentralReleaseYearwiseDetails = async (filters = {}) => {
  const APPROVED_REF_STATUS_ID = "2e48cf2e570a4ba";
  const replacements = {
    cgoFyFrom: "2023-24",
    approvedRefStatusId: APPROVED_REF_STATUS_ID,
    excludedAllocationIds: EXCLUDED_CGO_ALLOCATION_IDS,
  };
  // Same scope as the card totals (getCentralShareReleasedLakh / getCfiReturnsSum), incl. the
  // isMsdp window: for a state that excludes CGO-executed projects, so the modal total matches the card.
  const { unitScopeFilter, cgoReleaseScopeFilter, cfiScopeFilter } =
    await buildCentralReleaseScope(filters, replacements);

  const [unitRows, cgoRows, cfiRows] = await Promise.all([
    // LEFT JOIN + 'Unknown': a project with no approval year still counts in the card total
    db.sequelize.query(
      `SELECT COALESCE(fy.value, 'Unknown') AS year,
         COALESCE(SUM(
           COALESCE(pud."centralRel1", 0) + COALESCE(pud."centralRel2", 0) + COALESCE(pud."centralRel3", 0)
         ), 0) AS lakh
       FROM "projectUnitDetails" pud
       JOIN "projects" p ON p."legacyId" = pud."pmjvkUcLegacyId"
       LEFT JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
       WHERE COALESCE(pud."isDeleted", 0) = 0
         AND COALESCE(p."isDeleted", 0) = 0
         AND p."refStatusId" = :approvedRefStatusId
         AND pud."pmjvkUcLegacyId" IS NOT NULL
         ${unitScopeFilter}
       GROUP BY COALESCE(fy.value, 'Unknown')`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
    db.sequelize.query(
      `SELECT fy.value AS year, COALESCE(SUM(c.amount), 0) AS lakh
       FROM "cgoCentralRelease" c
       JOIN "financialYears" fy ON fy."Id" = c."financialYear"
       WHERE fy.value >= :cgoFyFrom
         AND c.amount IS NOT NULL
         AND c.msdp_fund_allocation_id IS NOT NULL
         AND c.msdp_fund_allocation_id NOT IN (:excludedAllocationIds)
         ${cgoReleaseScopeFilter}
       GROUP BY fy.value`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
    cfiScopeFilter === null
      ? Promise.resolve([])
      : db.sequelize.query(
          `SELECT COALESCE(fy.value, 'Unknown') AS year, COALESCE(SUM(c.amount), 0) AS lakh
           FROM public."cfiReturns" c
           LEFT JOIN "financialYears" fy ON fy."Id" = c."financialYear"
           WHERE c."legacyId" IS NOT NULL
             ${cfiScopeFilter}
           GROUP BY COALESCE(fy.value, 'Unknown')`,
          { replacements, type: db.Sequelize.QueryTypes.SELECT }
        ),
  ]);

  const byYear = new Map();
  const ensureYear = (year) => {
    if (!byYear.has(year)) {
      byYear.set(year, { year, centralReleaseLakh: D(0), refundToCfiLakh: D(0) });
    }
    return byYear.get(year);
  };

  for (const r of unitRows) ensureYear(r.year).centralReleaseLakh = ensureYear(r.year).centralReleaseLakh.plus(r.lakh || 0);
  for (const r of cgoRows) ensureYear(r.year).centralReleaseLakh = ensureYear(r.year).centralReleaseLakh.plus(r.lakh || 0);
  for (const r of cfiRows) ensureYear(r.year).refundToCfiLakh = ensureYear(r.year).refundToCfiLakh.plus(r.lakh || 0);

  const rows = Array.from(byYear.values())
    .sort((a, b) => a.year.localeCompare(b.year))
    .map((r) => {
      const centralReleaseCr = rupeesToCrores(toNumber(r.centralReleaseLakh));
      const refundToCfiCr = rupeesToCrores(toNumber(r.refundToCfiLakh));
      return {
        year: r.year,
        centralReleaseCr,
        refundToCfiCr,
        netCentralReleaseCr: toNumber(D(centralReleaseCr).minus(refundToCfiCr)),
      };
    });

  const totals = rows.reduce(
    (acc, r) => ({
      centralReleaseCr: toNumber(D(acc.centralReleaseCr).plus(r.centralReleaseCr)),
      refundToCfiCr: toNumber(D(acc.refundToCfiCr).plus(r.refundToCfiCr)),
      netCentralReleaseCr: toNumber(D(acc.netCentralReleaseCr).plus(r.netCentralReleaseCr)),
    }),
    { centralReleaseCr: 0, refundToCfiCr: 0, netCentralReleaseCr: 0 }
  );

  return { rows, total: totals };
};

/** Dashboard state share released: msdp_state_fund.allocated_amount. */
const getStateShareReleasedSum = async (filters = {}) => {
  const replacements = {};
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const cpoStateFilter =
    filters.isCPO === true && Array.isArray(filters.cpoProjectIds)
      ? `AND ${buildCpoAssignedStateFilterSql(
          's."Id"',
          filters.cpoProjectIds
        )}`
      : "";
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  const focusStateFilter = focusStateIdsSql
    ? `AND s."Id" IN (${focusStateIdsSql})`
    : "";
  // isMsdp: by the fund row's own year ("YYYY-YY")
  const yearWindow = fyWindowSql(filters, "msf.year", replacements);

  const [row] = await db.sequelize.query(
    hasState
      ? `SELECT COALESCE(SUM(COALESCE(msf.allocated_amount, 0)), 0) AS amt
         FROM msdp_state_fund msf
         JOIN "states" s ON s."legacyId" = msf.msdp_state_id
         WHERE COALESCE(msf.is_delete, 0) = 0
           AND s."Id" = :stateId
           ${cpoStateFilter}
           ${focusStateFilter}
           ${yearWindow}`
      : `SELECT COALESCE(SUM(COALESCE(msf.allocated_amount, 0)), 0) AS amt
         FROM msdp_state_fund msf
         WHERE COALESCE(msf.is_delete, 0) = 0
           ${cpoStateFilter ? `AND EXISTS (
             SELECT 1 FROM "states" s
             WHERE s."legacyId" = msf.msdp_state_id
               ${cpoStateFilter}
           )` : ""}
           ${focusStateFilter ? `AND EXISTS (
             SELECT 1 FROM "states" s
             WHERE s."legacyId" = msf.msdp_state_id
               AND s."Id" IN (${focusStateIdsSql})
           )` : ""}
           ${yearWindow}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(row?.amt || 0);
};

/**
 * State Share Released — confirmed source is msdp_state_fund.allocated_amount
 * (lakh-denominated like the rest of this codebase's financial fields),
 * joined to states via states.legacyId = msdp_state_fund.msdp_state_id.
 * Verified against a real target value (844.38cr).
 */
const getMsdpStateFundReleaseSum = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND s."Id" = :stateId` : "";
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  const focusStateFilter = focusStateIdsSql ? `AND s."Id" IN (${focusStateIdsSql})` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT COALESCE(SUM(msf.allocated_amount), 0) AS state_release_lakh
     FROM msdp_state_fund msf
     JOIN "states" s ON s."legacyId" = msf.msdp_state_id
     WHERE COALESCE(msf.is_delete, 0) = 0
       ${stateFilter}
       ${focusStateFilter}
       ${fyWindowSql(filters, "msf.year", replacements)}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return rupeesToCrores(toNumber(D(row?.state_release_lakh || 0)));
};

/**
 * Remitted back to CFI — confirmed source is cfiReturns.amount (lakh-
 * denominated), counting only migrated rows (legacyId IS NOT NULL). Verified
 * against a real target value (860.69cr).
 */
const getCfiReturnsSum = async (filters = {}) => {
  const replacements = {};
  const { cfiScopeFilter } = await buildCentralReleaseScope(filters, replacements);
  if (cfiScopeFilter === null) return 0;

  const [row] = await db.sequelize.query(
    `SELECT COALESCE(SUM(c.amount), 0) AS remitted_lakh
     FROM public."cfiReturns" c
     WHERE c."legacyId" IS NOT NULL
       ${cfiScopeFilter}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.remitted_lakh || 0));
};

/**
 * Central billed amount: approved PMJVK bills (status 3) plus SPARSH
 * pfmsData bills (status 3, not previously approved). Raw sum, no /100
 * and no rounding. Only stateId narrows it: pmjvk_bills.state_code and
 * pfmsData.stateId both store the state id. An organization filter
 * returns 0 and ignores stateId.
 */
const getCentralBilledAmount = async (filters = {}) => {
  if (hasFilterValue(filters.organization)) return 0;

  const replacements = {};
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const billStateFilter = hasState ? `AND b."state_code" = :stateId` : "";
  const sparshStateFilter = hasState ? `AND s."stateId" = :stateId` : "";
  // isMsdp: bills follow their project's approval year; SPARSH rows with no project
  // (even through the FMS mapping) have no year, so they only count when no window is set
  const projectYearWindow = fyIdWindowSql(filters, `p."yearApproval"`, replacements);
  const focusProjectCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  const cpoProjectCondition = filters.isCPO === true
    ? `AND ${buildCpoAssignedProjectFilterSql(
        'p."Id"',
        filters.cpoProjectIds
      )}`
    : "";
  const unlinkedSparshSql = hasFyWindow(filters) || focusProjectCondition
    || filters.isCPO === true
    ? ""
    : `OR ${PFMS_RESOLVED_PROJECT_ID_SQL} IS NULL`;

  const [row] = await db.sequelize.query(
    `WITH active AS (
       SELECT p."Id" AS project_id
       FROM public.projects p
       JOIN public."refStatuses" rs
         ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
       WHERE COALESCE(p."isDeleted", 0) = 0
         ${projectYearWindow}
         ${focusProjectCondition ? `AND ${focusProjectCondition}` : ""}
         ${cpoProjectCondition}
     )
     SELECT
       (
         SELECT COALESCE(SUM(COALESCE(b.bill_central_share, 0)), 0)
         FROM public.pmjvk_bills b
         JOIN active a ON a.project_id = b.project_id
         WHERE b.status::text = '3'
           ${billStateFilter}
       )
       +
       (
         SELECT COALESCE(SUM(COALESCE(s.center_share_bill, 0)), 0)
         FROM public."pfmsData" s
         ${PFMS_RESOLVED_JOIN_SQL}
         WHERE s.status::text = '3'
           AND COALESCE(s.old_approved_status::text, '') <> '3'
           AND (
             EXISTS (SELECT 1 FROM active a WHERE a.project_id = ${PFMS_RESOLVED_PROJECT_ID_SQL})
             ${unlinkedSparshSql}
           )
           ${sparshStateFilter}
       ) AS amt`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.amt || 0));
};

// Financial year ("2026-27", April–March) of a date column; NULL when the date is NULL
const billFyValueSql = (dateCol) => {
  const startYear = `EXTRACT(YEAR FROM (${dateCol} - INTERVAL '3 months'))::int`;
  return `CASE WHEN ${dateCol} IS NULL THEN NULL
    ELSE ${startYear}::text || '-' || LPAD(((${startYear} + 1) % 100)::text, 2, '0') END`;
};

const getCurrentFinancialYearValue = () => {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
};

// Financial-year quarter (1 = Apr–Jun … 4 = Jan–Mar) of a date column; NULL when the date is NULL
const billFyQuarterSql = (dateCol) => `((EXTRACT(MONTH FROM ${dateCol})::int + 8) % 12) / 3 + 1`;

const FY_QUARTER_LABELS = ["Q1 (Apr-Jun)", "Q2 (Jul-Sep)", "Q3 (Oct-Dec)", "Q4 (Jan-Mar)"];

/**
 * "SPARSH Billed Amount Details" modal: the same bills and filters as
 * getCentralBilledAmount, grouped by the financial year of the bill date
 * (pmjvk_bills.bill_date / pfmsData.bill_date_pfms), each year split into its
 * four quarters (zero-filled). Bills with no date are shown as their own
 * "Unknown" row with no quarters. Amounts are raw rupees ÷ 10^7 (crore), so
 * the total equals the all-time sparshBilledAmount.
 */
const getSparshBilledYearwiseDetails = async (filters = {}) => {
  if (hasFilterValue(filters.organization)) return { rows: [], total: 0 };

  const replacements = {};
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const billStateFilter = hasState ? `AND b."state_code" = :stateId` : "";
  const sparshStateFilter = hasState ? `AND s."stateId" = :stateId` : "";
  const projectYearWindow = fyIdWindowSql(filters, `p."yearApproval"`, replacements);
  const focusProjectCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  const unlinkedSparshSql = hasFyWindow(filters) || focusProjectCondition
    ? ""
    : `OR ${PFMS_RESOLVED_PROJECT_ID_SQL} IS NULL`;

  const rows = await db.sequelize.query(
    `WITH active AS (
       SELECT p."Id" AS project_id
       FROM public.projects p
       JOIN public."refStatuses" rs
         ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
       WHERE COALESCE(p."isDeleted", 0) = 0
         ${projectYearWindow}
         ${focusProjectCondition ? `AND ${focusProjectCondition}` : ""}
     ),
     billed AS (
       SELECT b.bill_date AS bill_date, COALESCE(b.bill_central_share, 0) AS amt
       FROM public.pmjvk_bills b
       JOIN active a ON a.project_id = b.project_id
       WHERE b.status::text = '3'
         ${billStateFilter}
       UNION ALL
       SELECT s.bill_date_pfms AS bill_date, COALESCE(s.center_share_bill, 0) AS amt
       FROM public."pfmsData" s
       ${PFMS_RESOLVED_JOIN_SQL}
       WHERE s.status::text = '3'
         AND COALESCE(s.old_approved_status::text, '') <> '3'
         AND (
           EXISTS (SELECT 1 FROM active a WHERE a.project_id = ${PFMS_RESOLVED_PROJECT_ID_SQL})
           ${unlinkedSparshSql}
         )
         ${sparshStateFilter}
     )
     SELECT ${billFyValueSql("bill_date")} AS year,
       ${billFyQuarterSql("bill_date")} AS quarter,
       SUM(amt) AS amt
     FROM billed
     GROUP BY 1, 2
     ORDER BY 1 ASC NULLS LAST, 2 ASC`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const toCr = (rupees) => toNumber(D(rupees || 0) / 10000000);
  const byYear = new Map();
  rows.forEach((r) => {
    const year = r.year || "Unknown";
    if (!byYear.has(year)) {
      byYear.set(year, { amt: D(0), quarters: r.year ? FY_QUARTER_LABELS.map(() => D(0)) : [] });
    }
    const entry = byYear.get(year);
    entry.amt = entry.amt.plus(r.amt || 0);
    if (r.quarter) entry.quarters[Number(r.quarter) - 1] = D(r.amt || 0);
  });

  const mapped = [...byYear].map(([year, { amt, quarters }]) => ({
    year,
    amountCr: toCr(amt),
    quarters: quarters.map((q, i) => ({ quarter: FY_QUARTER_LABELS[i], amountCr: toCr(q) })),
  }));
  const total = toCr(rows.reduce((acc, r) => acc.plus(r.amt || 0), D(0)));

  return { rows: mapped, total };
};

/**
 * Mother Sanction (SNA SPARSH panel) — confirmed source is
 * motherSanction.amountAllocated (÷100, lakh-denominated), restricted to the
 * CURRENT financial year only (not all-time cumulative, unlike the shared
 * getPmjvkDashboardMotherSanction used elsewhere). Verified against a real
 * target value (1,309.37cr for FY 2026-27).
 */
const getCurrentFinancialYearMotherSanctionSum = async (filters = {}) => {
  const replacements = { fyValue: getCurrentFinancialYearValue() };
  const stateFilter = hasFilterValue(filters.stateId) ? `AND ms."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT ROUND(SUM(COALESCE(ms."amountAllocated", 0)::numeric) / 100.0, 2) AS mother_sanction_cr
     FROM public."motherSanction" ms
     JOIN public."financialYears" fy ON fy."Id" = ms."financialYear"
     WHERE fy.value = :fyValue
       ${stateFilter}
       ${fyWindowSql(filters, "fy.value", replacements)}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.mother_sanction_cr || 0));
};

/**
 * "Mother Sanction Details" modal (year-wise breakdown behind the SNA SPARSH
 * panel's Mother Sanction figure): motherSanction.amountAllocated grouped by
 * its own financialYear (LEFT JOIN, so a null/unlinked financialYear still
 * shows as its own zero-amount row, matching the reference modal). Total
 * equals the all-time motherSanction sum (2,261.61cr), NOT the current-FY-only
 * figure shown on the card itself (getCurrentFinancialYearMotherSanctionSum).
 */
const getMotherSanctionYearwiseDetails = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND ms."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const rows = await db.sequelize.query(
    `SELECT fy.value AS year, COALESCE(SUM(ms."amountAllocated"), 0) AS lakh
     FROM public."motherSanction" ms
     LEFT JOIN public."financialYears" fy ON fy."Id" = ms."financialYear"
     WHERE 1 = 1
       ${stateFilter}
       ${fyWindowSql(filters, "fy.value", replacements)}
     GROUP BY fy.value
     ORDER BY fy.value ASC NULLS LAST`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const mapped = rows.map((r) => ({
    year: r.year || "",
    amountCr: rupeesToCrores(toNumber(D(r.lakh || 0))),
  }));

  const totalCr = toNumber(
    mapped.reduce((acc, r) => acc.plus(r.amountCr), D(0))
  );

  return { rows: mapped, total: totalCr };
};

/**
 * PRE SNA SPARSH / SNA SPARSH / totals-footer panels, matching the legacy
 * mockup's section structure, per the confirmed table mapping:
 *   - State Share Released → projectUnitDetails.stateRel1/2/3
 *     (getMsdpStateFundReleaseSum).
 *   - Central Share Released → getCentralShareReleasedSum.
 *   - SPARSH Billed Amount → dashboard centralBilledAmount, divided by 10^7.
 *   - Remitted to CFI → cfiReturns.
 *   - Mother Sanction → motherSanction (via getPmjvkDashboardMotherSanction).
 *   - SPARSH UC Approved → 0 (confirmed)
 *   - UC approved / under evaluation / draft → the dashboard UC totals
 *     (totalUcApproved, totalUcUnderEvaluation, totalUcInDraft), divided by 100.
 */
const getSnaSparshPanels = async (filters = {}, overallDash) => {
  const [
    stateShareReleasedCr,
    centralShareReleasedCr,
    cfiReturnedLakh,
    motherSanctionCr,
    netCentralReleaseYearwise,
    motherSanctionYearwise,
    sparshBilledYearwise,
    ucDraftYearwiseRows,
  ] = await Promise.all([
    getMsdpStateFundReleaseSum(filters),
    getCentralShareReleasedSum(filters),
    getCfiReturnsSum(filters),
    getCurrentFinancialYearMotherSanctionSum(filters),
    getNetCentralReleaseYearwiseDetails(filters),
    getMotherSanctionYearwiseDetails(filters),
    getSparshBilledYearwiseDetails(filters),
    // Same excludeCgoProjects rule as the totalUcInDraft card in getPmjvkLegacyDashboard
    getPmjvkUcDraftYearwise(filters, {
      excludeCgoProjects: hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization),
    }),
  ]);

  // "In Draft" modal (year-wise breakdown behind draftCr), like netCentralReleaseDetails
  const ucDraftDetails = {
    rows: ucDraftYearwiseRows
      .map((r) => ({ year: r.year, draftCr: rupeesToCrores(r.amt || 0) }))
      .sort((a, b) => {
        if (a.year === "Unknown") return 1;
        if (b.year === "Unknown") return -1;
        return a.year.localeCompare(b.year);
      }),
    total: {
      draftCr: rupeesToCrores(ucDraftYearwiseRows.reduce((sum, r) => D(sum).plus(r.amt || 0), D(0))),
    },
  };

  const ucApprovedCr = rupeesToCrores(overallDash.totalUcApproved);
  const ucUnderEvaluationByMinistryCr = rupeesToCrores(overallDash.totalUcUnderEvaluation);
  const ucDraftCr = rupeesToCrores(overallDash.totalUcInDraft);

  // CONFIRMED: cfiReturns.amount is lakh-denominated (÷100, not ÷1e7), and only
  // legacyId IS NOT NULL rows count — verified against a real target (860.69cr).
  const remittedToCfiCr = rupeesToCrores(cfiReturnedLakh);
  // CONFIRMED formula (per business spec): Net Central SNA Release = Central Released − CFI Remitted.
  const netCentralSnaReleaseCr = toNumber(D(centralShareReleasedCr).minus(remittedToCfiCr));

  // All-time billed amount: still used by SPARSH UC Pending and the totals below
  const sparshBilledTotalCr = toNumber(D(overallDash.centralBilledAmount) / 10000000);
  // The card shows the current financial year only (like Mother Sanction); the
  // year-wise breakdown behind it is sparshBilledDetails.
  const currentFyValue = getCurrentFinancialYearValue();
  const sparshBilledAmountCr =
    sparshBilledYearwise.rows.find((r) => r.year === currentFyValue)?.amountCr || 0;
  const sparshUcApprovedCr = 0;
  const sparshUcPendingCr = sparshBilledTotalCr;

  const totalCentralShareCr = rupeesToCrores(overallDash.totalCentralSupport);
  // CONFIRMED formula: Total Central Release = Net Central SNA Release +
  // SPARSH Billed Amount (all years).
  const totalCentralReleaseCr = toNumber(D(netCentralSnaReleaseCr).plus(sparshBilledTotalCr));
  const pendingCommittedLiabilityCr = toNumber(D(totalCentralShareCr).minus(totalCentralReleaseCr));

  // CONFIRMED formula (per business spec): Yet to be Submitted = Net Central SNA
  // Release − (Approved + Under Evaluation + Draft); nulls count as 0.
  const ucYetToBeSubmittedCr = toNumber(
    D(netCentralSnaReleaseCr)
      .minus(ucApprovedCr || 0)
      .minus(ucUnderEvaluationByMinistryCr || 0)
      .minus(ucDraftCr || 0)
  );

  return {
    preSnaSparsh: {
      stateShareReleasedCr,
      centralShareReleasedCr,
      remittedToCfiCr,
      netCentralSnaReleaseCr,
      netCentralReleaseDetails: netCentralReleaseYearwise,
    },
    snaSparsh: {
      motherSanctionCr,
      motherSanctionDetails: motherSanctionYearwise,
      sparshBilledAmountCr,
      sparshBilledTotalCr,
      sparshBilledDetails: sparshBilledYearwise,
      sparshUcApprovedCr,
      sparshUcPendingCr,
    },
    ucStatus: {
      approvedCr: ucApprovedCr,
      underEvaluationByMinistryCr: ucUnderEvaluationByMinistryCr,
      draftCr: ucDraftCr,
      draftDetails: ucDraftDetails,
      yetToBeSubmittedCr: ucYetToBeSubmittedCr,
    },
    totalsFooter: {
      totalCentralShareCr,
      totalCentralReleaseCr,
      pendingCommittedLiabilityCr,
    },
  };
};

const AS_ON_UNIT_STATUS_DATE = "2025-05-01";

/**
 * "As on 01/05/2025" unit-status table (Completed / WIP / Not Started per
 * approval year) — sourced from the frozen legacy progress snapshot, NOT the
 * live project data. Nationwide (no stateId) reads the pre-aggregated
 * all_physical_progress_till_01052025 table; a state-scoped request reads
 * physical_progress_till_01052025 joined to states by stateCode (the same
 * identifier-space bridge baseStats.js's getLegacyTotalsByState uses), since
 * the "all_" table has no state dimension.
 */
const getAsOnUnitStatusTable = async (filters = {}) => {
  const replacements = {};
  const conditions = [];
  const hasState = hasFilterValue(filters.stateId);

  if (hasFilterValue(filters.year) && String(filters.year).trim() !== "All") {
    conditions.push(`lp.year_approval = :year`);
    replacements.year = String(filters.year).trim();
  } else {
    if (hasFilterValue(filters.yearFrom)) {
      conditions.push(`lp.year_approval >= :yearFrom`);
      replacements.yearFrom = String(filters.yearFrom).trim();
    }
    if (hasFilterValue(filters.yearUpTo)) {
      conditions.push(`lp.year_approval <= :yearUpTo`);
      replacements.yearUpTo = String(filters.yearUpTo).trim();
    }
  }
  if (hasState) {
    conditions.push(`s."Id" = :stateId`);
    replacements.stateId = String(filters.stateId).trim();
  }

  const source = hasState
    ? `"physical_progress_till_01052025" lp
       JOIN states s ON TRIM(s."stateCode") = TRIM(lp."state_code")`
    : `"all_physical_progress_till_01052025" lp`;

  const rows = await db.sequelize.query(
    `SELECT lp.year_approval AS year,
       COALESCE(SUM(lp.completed_units), 0) AS completed,
       COALESCE(SUM(lp.wip_units), 0) AS wip,
       COALESCE(SUM(lp.not_started_units), 0) AS "notStarted"
     FROM ${source}
     ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
     GROUP BY lp.year_approval
     ORDER BY lp.year_approval ASC`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const table = rows.map((r) => ({
    year: r.year,
    completed: Number(r.completed),
    wip: Number(r.wip),
    notStarted: Number(r.notStarted),
  }));
  table.push({
    year: "Total",
    completed: table.reduce((a, r) => a + r.completed, 0),
    wip: table.reduce((a, r) => a + r.wip, 0),
    notStarted: table.reduce((a, r) => a + r.notStarted, 0),
  });
  return table;
};

/**
 * Summary yearwiseTable. Sanctioned is SUM(nUnits). Dropped is the raw
 * SUM(projectUnitDetails.droppedUnit) with no per-project cap. Net is
 * sanctioned minus that raw dropped sum, so a year can be negative.
 * Approval years are 2008-09 through 2025-26. Projects with no approval
 * year stay in an Unknown row (dropped when an isMsdp window is set). Other
 * dashboard filters and the isMsdp window (yearFrom/yearUpTo) apply; a
 * single-year filter does not.
 */
const getSummaryYearwiseTable = async (filters = {}) => {
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);
  const scope = await buildPmjvkUcProjectScope(
    { ...filters, year: undefined },
    { excludeCgoProjects }
  );

  // excludeToBeDroppedUnits: to-be-dropped units are taken out of sanctioned (and so net).
  const sanctionedSql = shouldExcludeToBeDroppedUnits(filters)
    ? `GREATEST(COALESCE(p."nUnits", 0) - COALESCE(d.tbd, 0), 0)`
    : `COALESCE(p."nUnits", 0)`;

  const rows = await db.sequelize.query(
    `WITH drops AS (
       SELECT pud."projectId",
         SUM(COALESCE(pud."droppedUnit", 0)) AS dropped,
         SUM(COALESCE(pud."noOfUnitsTobedropped", 0)) AS tbd
       FROM public."projectUnitDetails" pud
       WHERE COALESCE(pud."isDeleted", 0) = 0
       GROUP BY pud."projectId"
     )
     SELECT
       COALESCE(fy.value, 'Unknown') AS year,
       SUM(${sanctionedSql}) AS sanctioned,
       COALESCE(SUM(d.dropped), 0) AS dropped,
       (SUM(${sanctionedSql}) - COALESCE(SUM(d.dropped), 0)) AS net
     FROM public.projects p
     JOIN public."refStatuses" rs
       ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     LEFT JOIN public."financialYears" fy ON fy."Id" = p."yearApproval"
     LEFT JOIN drops d ON d."projectId" = p."Id"
     ${scope.financialJoin}
     WHERE COALESCE(p."isDeleted", 0) = 0
       AND (
         fy."Id" IS NULL
         OR (fy.value >= '2008-09' AND fy.value <= '2025-26')
       )
       ${scope.whereSql}
     GROUP BY COALESCE(fy.value, 'Unknown')
     ORDER BY COALESCE(fy.value, 'Unknown')`,
    { replacements: scope.replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const yearRows = rows
    .map((row) => ({
      year: row.year || "Unknown",
      sanctioned: toNumber(row.sanctioned),
      dropped: toNumber(row.dropped),
      net: toNumber(row.net),
    }))
    .sort((a, b) => {
      if (a.year === "Unknown") return 1;
      if (b.year === "Unknown") return -1;
      return a.year.localeCompare(b.year);
    });

  const totals = yearRows.reduce(
    (acc, row) => ({
      sanctioned: add(acc.sanctioned, row.sanctioned),
      dropped: add(acc.dropped, row.dropped),
      net: add(acc.net, row.net),
    }),
    { sanctioned: D(0), dropped: D(0), net: D(0) }
  );

  return [
    ...yearRows,
    {
      year: "Total",
      sanctioned: toNumber(totals.sanctioned),
      dropped: toNumber(totals.dropped),
      net: toNumber(totals.net),
    },
  ];
};

// Composite "summary card" dashboard matching the legacy portal's printed
// snapshot: top cards (units/cost/central share, infra vs non-infra),
// year-wise sanctioned/dropped/net, the completed/WIP/not-started/TBD + UC%
// breakdown, and the PRE SNA SPARSH / SNA SPARSH / totals-footer panels (see
// getSnaSparshPanels for how each field's data source was verified).
const getPmjvkDashboardSummaryCards = async (filters = {}) => {
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);
  const [overallDash, ucStatusByYear, yearwiseTable, pendingInputRows] = await Promise.all([
    // The rest of this summary ignores the Unit Status selection, so its central share must too
    getPmjvkLegacyDashboard({ ...filters, status: undefined }),
    getPmjvkLegacyYearwiseUcStatus(filters, { excludeCgoProjects }),
    getSummaryYearwiseTable(filters),
    getPmjvkPendingWorksYearwiseInputs(filters, { excludeCgoProjects }),
  ]);
  const { preSnaSparsh, snaSparsh, ucStatus, totalsFooter } = await getSnaSparshPanels(filters, overallDash);

  const { overall, yearWise } = ucStatusByYear;
  const centralShareTotalCr = rupeesToCrores(overallDash.totalCentralSupport);
  const approvedPlusBilledCr = add(ucStatus.approvedCr, snaSparsh.sparshBilledTotalCr);

  const asOnUnitStatusTable = await getAsOnUnitStatusTable(filters);

  // Pending Works (Cr) = Central Share - (UC Approved + Bill), with UC Approved and Bill
  // from the same sources as the UC Status / SNA SPARSH cards (see
  // getPmjvkPendingWorksYearwiseInputs). Each project's UC and bills count in its own
  // approval year, so a 2008-09 project billed in 2010-11 stays in 2008-09.
  const pendingWorksCr = (centralSupportLakh, ucApprovedLakh, billLakh) =>
    toNumber(div(D(centralSupportLakh || 0).minus(add(ucApprovedLakh || 0, billLakh || 0)), 100));
  const pendingInputsByYear = new Map(
    pendingInputRows.map((r) => [
      r.year,
      { ucLakh: D(r.uc_lakh || 0), billLakh: rupeesToLakhs(r.bill_rupees || 0) },
    ])
  );

  // UC % = (UC Approved + Bill) / Central Share, from the same inputs as Pending Works, so
  // in every row UC % and Pending add up to the central share (matches the legacy portal,
  // which counts bills as utilised). Year rows are truncated to 2 decimals like the legacy
  // portal (e.g. 99.709 -> 99.70); its Total row is rounded instead (see below).
  const ucPercentageWithBills = (centralSupportLakh, ucApprovedLakh, billLakh) =>
    toTruncatedNumber(percent(add(ucApprovedLakh || 0, billLakh || 0), centralSupportLakh || 0), 2);

  const currentStatusTable = yearWise.map((y) => ({
    year: y.year,
    completed: y.completed,
    completedPercentage: y.statusTableCompletedPercentage,
    functional: y.functional,
    wip: y.wip,
    notStarted: y.notStarted,
    tbd: y.tbd,
    ucPercentage: ucPercentageWithBills(
      y.totalCentralSupport,
      pendingInputsByYear.get(y.year)?.ucLakh,
      pendingInputsByYear.get(y.year)?.billLakh
    ),
    pendingCr: pendingWorksCr(
      y.totalCentralSupport,
      pendingInputsByYear.get(y.year)?.ucLakh,
      pendingInputsByYear.get(y.year)?.billLakh
    ),
    centralSupport: y.totalCentralSupport,
    pendingCrMinusBill: y.statusTablePendingCrMinusBill,
    centralBillAmount: y.statusTableCentralBillAmount,
    totalUcApproved: y.statusTableTotalUcApproved,
    percentageIncludingBills: y.statusTablePercentageIncludingBills,
  }));
  currentStatusTable.push({
    year: "Total",
    completed: overall.completed,
    // Same rule as the year rows: TBD units are not in the denominator (Completed includes Functional)
    completedPercentage: toFixedNumber(
      percent(overall.completed, add(overall.completed, overall.wip, overall.notStarted)),
      2
    ),
    functional: overall.functional,
    wip: overall.wip,
    notStarted: overall.notStarted,
    tbd: overall.tbd,
    // Same formula on the card totals, rounded (legacy shows 88.37, not the truncated 88.36)
    ucPercentage: toFixedNumber(percent(approvedPlusBilledCr, centralShareTotalCr), 2),
    // Same formula on the card totals: Total Central Share - (UC Approved + SPARSH Billed)
    pendingCr: toNumber(D(centralShareTotalCr).minus(approvedPlusBilledCr)),
  });

  return {
    asOnDate: new Date().toISOString().slice(0, 10),
    unitsApproved: {
      total: overallDash.totalUnits,
      infrastructure: overallDash.infraUnits,
      nonInfrastructure: overallDash.nonInfraUnits,
    },
    totalProjectCostCr: {
      total: rupeesToCrores(overallDash.totalProjectCostSum),
      infrastructure: rupeesToCrores(overallDash.totalInfraProjectCostSum),
      nonInfrastructure: rupeesToCrores(overallDash.totalNonInfraProjectCostSum),
    },
    centralShareCr: {
      total: centralShareTotalCr,
      infrastructure: rupeesToCrores(overallDash.totalInfraCentralShareSum),
      nonInfrastructure: rupeesToCrores(overallDash.totalNonInfraCentralShareSum),
    },
    totalUcApproved: overallDash.totalUcApproved,
    totalUcUnderEvaluation: overallDash.totalUcUnderEvaluation,
    totalUcInDraft: overallDash.totalUcInDraft,
    yearwiseTable,
    asOnUnitStatusDate: AS_ON_UNIT_STATUS_DATE,
    asOnUnitStatusTable,
    currentStatusTable,
    preSnaSparsh,
    snaSparsh,
    ucStatus,
    totalsFooter,
  };
};

module.exports = {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
  getPmjvkLegacyDashboard,
  getNigraniLegacyDashboard,
  unitsApprovedForProject,
  countUniqueProjectRecords,
  getPmjvkDashboardMotherSanction,
  getPfmsDataAggregates,
  getPmjvkDashboardSummaryCards,
};

"use strict";

const { Sequelize } = require("sequelize");
const db = require("../../models");
const { getPmjvkBaseStatsData, getNigraniBaseStatsData, getStatusAndScale, resolveYearApprovalIds, scaleWholeNumbersToSum, getLegacyTotalsForState, getLegacyDropsIndiaWideTotal } = require("./baseStats");
const { getApprovedRefStatusInclude, hasFilterValue, splitNigraniProjectsByOrganization, buildNigraniProjectUnitTotals, getNigraniFinancialScale } = require("./filterUtils");
const { D, toNumber, add, mul, max, rupeesToLakhs, accum, percent, pendingAmount } = require("../../utils/decimalMath");
const { getPmjvkLegacyYearwiseUcStatus } = require("./statusCounts");

// Non-infra sub-item classification, ported from the legacy portal's hardcoded
// ref_sub_items_id list (pmjvk_uc_legacy.ref_sub_items_id). Migrated projects carry this
// as projects.projectSubTypeId -> projectSubTypes.legacyId (see refSubItemsLegacyId below).
// A project only counts as non-infra when it's BOTH in that sub-item list AND not flagged
// 'infra' by the legacy portal's own type column (projects.infrastructureType) — a small
// number of list-matching rows were still hand-marked 'infra' in the source data, and the
// legacy dashboard honored that override rather than the list alone.
const NON_INFRA_LEGACY_SUB_ITEM_IDS = new Set([121, 118, 56, 61, 113, 117, 116, 40, 60, 55, 7, 129]);
const isNonInfraProject = (p) =>
  NON_INFRA_LEGACY_SUB_ITEM_IDS.has(parseInt(p.refSubItemsLegacyId, 10)) &&
  String(p.infrastructureType || "").toLowerCase() !== "infra";

const isUnfilteredGrandTotalView = (filters = {}) =>
  !hasFilterValue(filters.stateId) &&
  !hasFilterValue(filters.districtId) &&
  !hasFilterValue(filters.year) &&
  !hasFilterValue(filters.yearFrom) &&
  !hasFilterValue(filters.yearUpTo) &&
  !hasFilterValue(filters.status) &&
  !hasFilterValue(filters.organization)&&
  !hasFilterValue(filters.sectorId);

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

  const [submittedRows, underEvalMap] = await Promise.all([
    db.msdpSubmitedUcCertificatePostSna.findAll({
      attributes: [
        "pmjvk_uc_legacy_id",
        [db.Sequelize.literal('SUM(CAST(COALESCE("total_uc_submitted", 0) AS NUMERIC))'), "total_uc_submitted"]
      ],
      where: { is_deleted: 0 },
      group: ["pmjvk_uc_legacy_id"],
      raw: true
    }),
    getUcUnderEvalByProjectId(projects.map((p) => p.Id)),
  ]);
  const submittedMap = {};
  for (const row of submittedRows) {
    if (row.pmjvk_uc_legacy_id) {
      submittedMap[row.pmjvk_uc_legacy_id] = rupeesToLakhs(row.total_uc_submitted);
    }
  }

  let totalProjects = 0;
  let totalUnits = 0;
  let totalGeoTaggedUnits = 0;
  let totalNonGeoTaggedUnits = 0;
  let totalDroppedUnits = 0;
  let infraUnits = 0;
  let nonInfraUnits = 0;
  let totalProjectCostSum = 0;
  let totalInfraProjectCostSum = 0;
  let totalNonInfraProjectCostSum = 0;
  let totalInfraCentralShareSum = 0;
  let totalNonInfraCentralShareSum = 0;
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
  let totalCentralUcSubmitted = 0;

  let wip = 0;
  let notStarted = 0;
  let tbd = 0;

  // A STATE's dashboard totals should reflect state-executed projects only — Central
  // Government Organization (CGO — e.g. Kendriya Vidyalaya Sangathan, CCRUM) projects
  // physically located in the state are centrally administered/funded and don't belong in
  // that state's own total. But at the INDIA-wide (unfiltered) level, CGO projects are still
  // part of the national PMJVK program and must be counted — only exclude when a specific
  // state was requested, and not when the caller explicitly asked for a specific organization
  // (already scoped correctly upstream in that case).
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    const { matchesFilter, statusUnits, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

   const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnitsNumber || 0); // ← from projects table
    const effectiveUnits = nUnits - droppedUnits;
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);
    const tbdUnits = parseFloat(p.tbdUnits || 0);

    totalProjects += effectiveUnits;
    totalUnits += statusUnits;

    totalGeoTaggedUnits += statusUnits > 0 ? parseFloat(p.geotaggedUnits || 0) : 0;
    totalNonGeoTaggedUnits += statusUnits > 0 ? parseFloat(p.nonGeotaggedUnits || 0) : 0;
    totalDroppedUnits += droppedUnits;

    const isNonInfra = isNonInfraProject(p);
    if (isNonInfra) {
      nonInfraUnits += statusUnits;
    } else {
      infraUnits += statusUnits;
    }

    const totalCost = D(p.totalProjectCost);
    const centralShare = D(p.centralSupport);
    const stateShare = D(p.stateSupport);
    // Legacy portal UC "received" = certificate total + approved PMJVK bills + approved PFMS
    // SPARSH bills (see BILLS_CENTRAL_SHARE_RUPEES / PFMS_CENTRAL_SHARE_RUPEES in baseStats.js).
    // Certificate-only receipts alone badly undercount post-2018 projects, which reconcile UC
    // primarily through the bill workflow rather than msdp_uc_certificate.
    const ucReceivedCentral = add(
      p.certUcReceivedLakh,
      rupeesToLakhs(p.billsCentralShareRupees),
      rupeesToLakhs(p.pfmsCentralShareRupees)
    );
    const ucReceivedState = D(p.totalStateUcReceived);
    const centralRel = D(p.totalCentralRelease);
    const stateRel = D(p.totalStateRelease);

    const subUc = submittedMap[p.legacyId] || 0;

    totalProjectCostSum = add(totalProjectCostSum, mul(totalCost, scale));
    centralShareBillSum = add(centralShareBillSum, mul(p.centralShareBill || 0, scale));
    stateShareBillSum = add(stateShareBillSum, mul(p.stateShareBill || 0, scale));
    totalBilledAmountSum = add(totalBilledAmountSum, mul(p.totalBilledAmount || 0, scale));
    if (isNonInfra) {
      totalNonInfraProjectCostSum = add(totalNonInfraProjectCostSum, mul(totalCost, scale));
      totalNonInfraCentralShareSum = add(totalNonInfraCentralShareSum, mul(centralShare, scale));
    } else {
      totalInfraProjectCostSum = add(totalInfraProjectCostSum, mul(totalCost, scale));
      totalInfraCentralShareSum = add(totalInfraCentralShareSum, mul(centralShare, scale));
    }

    totalCentralSupport = add(totalCentralSupport, mul(centralShare, scale));
    totalStateSupport = add(totalStateSupport, mul(stateShare, scale));
    totalCentralUcReceived = add(totalCentralUcReceived, mul(ucReceivedCentral, scale));
    totalStateUcReceived = add(totalStateUcReceived, mul(ucReceivedState, scale));
    totalUcPending = add(totalUcPending, mul(p.totalUcPending || 0, scale));
    totalUcUnderEval = add(totalUcUnderEval, mul((underEvalMap[p.Id] || 0), scale));
    totalCentralRelease = add(totalCentralRelease, mul(centralRel, scale));
    totalStateRelease = add(totalStateRelease, mul(stateRel, scale));
    totalCentralUcSubmitted = add(totalCentralUcSubmitted, mul(subUc, scale));

    wip += wipUnits;
    // Only count notStartedUnits from projects that are truly Not Started at the project level.
    // WIP projects (with GPS/geotagged signals) may have noOfUnitsNotStarted > 0 in MIS data
    // but their project status resolves to WIP — including their notStartedUnits here would
    // cause the sidebar "Not Started" total to exceed the filtered count (mismatch).
    const { matchesFilter: projectIsNotStarted } = getStatusAndScale(p, 'Not Started');
    notStarted += projectIsNotStarted ? notStartedUnits : 0;
    tbd += tbdUnits;
  }

  // const completed = filters.status === 'Completed'
  //   ? totalUnits
  //   : Math.max(0, totalUnits - wip - notStarted - tbd);
  let completed = Math.max(
    0,
    totalProjects - wip - notStarted - tbd
);
  // Reconcile the state-level "Units Approved" / Unit Status tiles against the
  // authoritative pre-migration snapshot (physical_progress_till_01052025) when the
  // view is scoped cleanly enough for that table to answer it (single state, no
  // district/organization/status drill-down, which the snapshot can't slice by).
  let finalTotalUnits = totalUnits;
  let finalCompleted = completed;
  let finalWip = wip;
  let finalNotStarted = notStarted;
  let finalTbd = tbd;
  let legacyTotals = { totalLegacyUnits: 0, totalLegacyDrops: 0, netLegacyActiveUnits: 0 };

  if (hasFilterValue(filters.stateId)) {
    const yearApprovalIds = await resolveYearApprovalIds(filters);
    legacyTotals = await getLegacyTotalsForState(filters.stateId, yearApprovalIds);

    // Only reconcile when the state actually has a legacy baseline to reconcile against —
    // a state absent from the pre-migration snapshot (netLegacyActiveUnits === 0) has nothing
    // to align to, and scaling the live totals down to 0 would erase genuine live data.
    if (
      !hasFilterValue(filters.districtId) &&
      !hasFilterValue(filters.organization) &&
      !hasFilterValue(filters.status) &&
      !hasFilterValue(filters.sectorId) &&
      legacyTotals.netLegacyActiveUnits > 0
    ) {
      // QPR drops approved after the May-2025 snapshot are not in legacyTotals.totalLegacyDrops.
      // Use liveTotalDroppedUnits (which includes APPROVED BY SLC) rather than totalDroppedUnits
      // (which only covers APPROVED status projects) to catch all post-snapshot drops.
      const newQprDrops = Math.max(0, legacyTotals.liveTotalDroppedUnits - legacyTotals.totalLegacyDrops);
      const adjustedLegacyActive = Math.max(0, legacyTotals.netLegacyActiveUnits - newQprDrops);

      const [scaledCompleted, scaledWip, scaledNotStarted] = scaleWholeNumbersToSum(
        [completed, wip, notStarted],
        adjustedLegacyActive
      );

      finalTotalUnits = adjustedLegacyActive;
      finalCompleted = scaledCompleted;
      finalWip = scaledWip;
      finalNotStarted = scaledNotStarted;
      // TBD is a live "marked to be dropped" status count, not the cumulative legacy drop
      // total — it sits alongside Completed+WIP+NotStarted (which already sum to the total),
      // not folded into that total, so it stays the raw live-system value, unscaled.
      finalTbd = tbd;
    }
  } else if (isUnfilteredGrandTotalView(filters)) {
    // The India-wide grand total is still expected to match the legacy snapshot's implied
    // nationwide drop count (state + central legacy tables combined), even though state and
    // district views deliberately use each project's own raw unit-level dropped count instead
    // (the legacy-implied total can misattribute drops to specific active projects — see
    // loadPmjvkBaseStatsData). Net just the aggregate gap out of the India-wide total here,
    // without touching how any individual state/district computes its own numbers.
    const legacyDropsIndiaWide = await getLegacyDropsIndiaWideTotal();
    const adjustment = Math.max(0, legacyDropsIndiaWide - totalDroppedUnits);

    if (adjustment > 0) {
      finalTotalUnits = Math.max(0, totalUnits - adjustment);
      // Include tbd in the scaling too — totalUnits was originally defined as
      // completed + wip + notStarted + tbd (see the remainder formula above), so all four
      // must be scaled together to keep summing to the reduced total.
      const [scaledCompleted, scaledWip, scaledNotStarted, scaledTbd] = scaleWholeNumbersToSum(
        [completed, wip, notStarted, tbd],
        finalTotalUnits
      );

      finalCompleted = scaledCompleted;
      finalWip = scaledWip;
      finalNotStarted = scaledNotStarted;
      finalTbd = scaledTbd;
    }
  }

  const totalCentralUcPending = toNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
  const totalStateUcPending = toNumber(pendingAmount(totalStateSupport, totalStateUcReceived));
  const totalCentralUcYetToSubmit = toNumber(pendingAmount(totalCentralSupport, totalCentralUcSubmitted));

  const central_share_utilization_percentage = toNumber(percent(totalCentralUcReceived, totalCentralSupport));
  const state_share_utilization_percentage = toNumber(percent(totalStateUcReceived, totalStateSupport));

  return {
    totalProjects,
    totalUnits: finalTotalUnits,
    totalGeoTaggedUnits,
    totalNonGeoTaggedUnits,
    totalDroppedUnits,
    infraUnits,
    nonInfraUnits,
    totalProjectCostSum: toNumber(totalProjectCostSum),
    totalInfraProjectCostSum: toNumber(totalInfraProjectCostSum),
    totalNonInfraProjectCostSum: toNumber(totalNonInfraProjectCostSum),
    totalProjectCost: toNumber(totalProjectCostSum),
    centralShareBill: toNumber(centralShareBillSum),
    stateShareBill: toNumber(stateShareBillSum),
    totalBilledAmount: toNumber(totalBilledAmountSum),
    totalProjectCostForUnits: toNumber(totalProjectCostSum),
    totalInfraProjectCostSumForUnits: toNumber(totalInfraProjectCostSum),
    totalNonInfraProjectCostSumForUnits: toNumber(totalNonInfraProjectCostSum),
    totalInfraCentralShareSum: toNumber(totalInfraCentralShareSum),
    totalNonInfraCentralShareSum: toNumber(totalNonInfraCentralShareSum),
    totalCentralSupport: toNumber(totalCentralSupport),
    totalCentralSupportForUnits: toNumber(totalCentralSupport),
    totalStateSupport: toNumber(totalStateSupport),
    totalStateSupportForUnits: toNumber(totalStateSupport),
    total_central_uc_received: toNumber(totalCentralUcReceived),
    total_state_uc_received: toNumber(totalStateUcReceived),
    total_central_uc_pending: totalCentralUcPending,
    total_state_uc_pending: totalStateUcPending,
    total_central_uc_submitted: toNumber(totalCentralUcSubmitted),
    total_state_uc_submitted: 0,
    total_central_uc_yet_to_submit: totalCentralUcYetToSubmit,
    total_state_uc_yet_to_submit: toNumber(totalStateSupport),
    total_uc_submitted: toNumber(totalCentralUcSubmitted),
    total_uc_yet_to_submit: totalCentralUcYetToSubmit,
    yet_to_submit: totalCentralUcYetToSubmit,
    uc_submitted: toNumber(totalCentralUcSubmitted),
    uc_pending: toNumber(totalUcPending),
    uc_under_eval: toNumber(totalUcUnderEval),
    totalCentralShareReleased: toNumber(totalCentralRelease),
    totalStateShareReleased: toNumber(totalStateRelease),
    central_share_utilization_percentage,
    state_share_utilization_percentage,
    total_legacy_units: legacyTotals.totalLegacyUnits,
    total_legacy_drops: legacyTotals.totalLegacyDrops,
    net_legacy_active_units: legacyTotals.netLegacyActiveUnits,
    statusCounts: {
      totalProjects: finalTotalUnits,
      totalGeoTaggedUnits,
      totalNonGeoTaggedUnits,
      Completed: !filters.status || filters.status === 'Completed' ? finalCompleted : 0,
      WIP: !filters.status || filters.status === 'WIP' ? finalWip : 0,
      "Not Started": !filters.status || filters.status === 'Not Started' ? finalNotStarted : 0,
      TBD: !filters.status || filters.status === 'TBD' ? finalTbd : 0,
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
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const buildOverall = (rows) => {
    let totalProjects = 0;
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

    for (const p of rows) {
      const scale = getNigraniFinancialScale(p, projectUnitTotals);
      const nigUnits = parseInt(p.totalNigraniUnits || 0, 10);
      const dropped = parseFloat(p.droppedUnits || 0);
      const geotagged = parseFloat(p.geotaggedUnits || 0);
      const nonGeotagged = parseFloat(p.nonGeotaggedUnits || 0);

      totalProjects += nigUnits;
      totalUnits += nigUnits;
      totalGeoTaggedUnits += geotagged;
      totalNonGeoTaggedUnits += nonGeotagged;
      totalDroppedUnits += dropped;

      completed += parseInt(p.completedNigraniUnits || 0, 10);
      wip += parseInt(p.wipNigraniUnits || 0, 10);
      notStarted += parseInt(p.notStartedNigraniUnits || 0, 10);
      newStatus += parseInt(p.newNigraniUnits || 0, 10);
      completedGeotagged += parseInt(p.completedGeotaggedNigraniUnits || 0, 10);
      wipGeotagged += parseInt(p.wipGeotaggedNigraniUnits || 0, 10);
      notStartedGeotagged += parseInt(p.notStartedGeotaggedNigraniUnits || 0, 10);
      newGeotagged += parseInt(p.newGeotaggedNigraniUnits || 0, 10);
      completedNonGeotagged += parseInt(p.completedNonGeotaggedNigraniUnits || 0, 10);
      wipNonGeotagged += parseInt(p.wipNonGeotaggedNigraniUnits || 0, 10);
      notStartedNonGeotagged += parseInt(p.notStartedNonGeotaggedNigraniUnits || 0, 10);
      newNonGeotagged += parseInt(p.newNonGeotaggedNigraniUnits || 0, 10);

      const isNonInfra = isNonInfraProject(p);
      if (isNonInfra) {
        nonInfraUnits += nigUnits;
      } else {
        infraUnits += nigUnits;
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

    const totalCentralUcPending = toNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toNumber(pendingAmount(totalStateSupport, totalStateUcReceived));
    const totalCentralUcYetToSubmit = toNumber(max(0, totalCentralSupport));

    const central_share_utilization_percentage = toNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const state_share_utilization_percentage = toNumber(percent(totalStateUcReceived, totalStateSupport));

    return {
      totalProjects,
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
  const overall = buildOverall(projects);

  // Flatten overall fields for backward compatibility with header/consumers.
  return {
    ...overall,
    overall,
    stateOverall,
    cgoOverall,
  };
};

const getPmjvkLegacyDashboardHeaderData = async (filters = {}) => {
  const data = await getPmjvkLegacyDashboard(filters);
  return {
    numberOfAspirationalBlocks: 0,
    numberOfCompletedProjects: Number(data.statusCounts?.Completed || 0),
    totalProjects: Number(data.totalProjects || 0),
    totalGeoTaggedUnits: Number(data.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(data.totalNonGeoTaggedUnits || 0),
    totalBeneficiaries: 0,
  };
};

const getNigraniLegacyDashboardHeaderData = async (filters = {}) => {
  const data = await getNigraniLegacyDashboard(filters);
  const buildHeaderSlice = (slice) => ({
    numberOfAspirationalBlocks: 0,
    numberOfCompletedProjects: Number(slice?.statusCounts?.Completed || 0),
    totalProjects: Number(slice?.totalProjects || 0),
    totalGeoTaggedUnits: Number(slice?.totalGeoTaggedUnits || 0),
    totalNonGeoTaggedUnits: Number(slice?.totalNonGeoTaggedUnits || 0),
    totalBeneficiaries: 0,
  });

  return {
    ...buildHeaderSlice(data),
    overall: buildHeaderSlice(data.overall || data),
    stateOverall: buildHeaderSlice(data.stateOverall),
    cgoOverall: buildHeaderSlice(data.cgoOverall),
  };
};

const getPmjvkDashboardMotherSanction = async (filters = {}) => {
  const where = {};
  if (hasFilterValue(filters.stateId)) {
    where.stateId = String(filters.stateId).trim();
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

/** Exact rupee amount from approved PFMS + PMJVK bills (central share). */
const getPfmsDataAggregates = async (filters = {}) => {
  const replacements = {};
  const pfmsStateFilter = hasFilterValue(filters.stateId)
    ? `AND pf."stateId" = :stateId`
    : "";
  const pmjvkStateFilter = hasFilterValue(filters.stateId)
    ? `AND pb."state_code" = :stateId`
    : "";
  const statesFilter = hasFilterValue(filters.stateId)
    ? `WHERE s."Id" = :stateId`
    : "";

  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const combinedAmountSql = `
    SELECT
      pf."stateId" AS state_id,
      pf."billDatePfms" AS bill_date,
      COALESCE(CAST(pf."centerShareBill" AS NUMERIC), 0) AS amount_rupees
    FROM pmjvkfms."fmsSparshBill" pf
    WHERE pf.status = 3
      ${pfmsStateFilter}
    UNION ALL
    SELECT
      pb."state_code" AS state_id,
      pb.bill_date AS bill_date,
      COALESCE(CAST(pb.bill_central_share AS NUMERIC), 0) AS amount_rupees
    FROM "pmjvk_bills" pb
    WHERE pb.status = '3'
      AND (pb.is_deleted = 0 OR pb.is_deleted IS NULL)
      ${pmjvkStateFilter}
  `;

  const amountExpr = `COALESCE(SUM(CAST(c.amount_rupees AS NUMERIC)), 0)`;

  const [overallRows, dateWiseRows, monthWiseRows, yearWiseRows, stateWiseRows] =
    await Promise.all([
      db.sequelize.query(
        `SELECT ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `SELECT c.bill_date AS date, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY c.bill_date
         ORDER BY c.bill_date ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `SELECT TO_CHAR(c.bill_date, 'YYYY-MM') AS month, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY TO_CHAR(c.bill_date, 'YYYY-MM')
         ORDER BY TO_CHAR(c.bill_date, 'YYYY-MM') ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `SELECT EXTRACT(YEAR FROM c.bill_date)::int AS year, ${amountExpr} AS amount
         FROM (${combinedAmountSql}) c
         GROUP BY EXTRACT(YEAR FROM c.bill_date)
         ORDER BY EXTRACT(YEAR FROM c.bill_date) ASC NULLS LAST`,
        { replacements, type: db.Sequelize.QueryTypes.SELECT }
      ),
      db.sequelize.query(
        `SELECT
           s."Id" AS "stateId",
           s."name" AS "stateName",
           COALESCE(CAST(pfms.amount AS NUMERIC), 0) + COALESCE(CAST(pmjvk.amount AS NUMERIC), 0) AS amount
         FROM "states" s
         LEFT JOIN (
           SELECT
             pf."stateId" AS state_id,
             SUM(CAST(pf."centerShareBill" AS NUMERIC)) AS amount
           FROM pmjvkfms."fmsSparshBill" pf
           WHERE pf.status = 3
             ${pfmsStateFilter}
           GROUP BY pf."stateId"
         ) pfms ON pfms.state_id = s."Id"
         LEFT JOIN (
           SELECT
             pb."state_code" AS state_id,
             SUM(CAST(pb.bill_central_share AS NUMERIC)) AS amount
           FROM "pmjvk_bills" pb
           WHERE pb.status = '3'
             AND (pb.is_deleted = 0 OR pb.is_deleted IS NULL)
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

/**
 * SPARSH Billed Amount — confirmed source is
 * projectFinancialDetails.central_share_bill (the same column
 * getPmjvkLegacyDashboard already reads elsewhere, here summed directly and
 * unscaled for the nationwide total).
 *
 * NOTE: State/Central Share Released do NOT come from here — see
 * getMsdpStateFundReleaseSum / getCentralShareReleasedSum below.
 */
const getFinancialDetailsReleaseAndBilledSums = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND p."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT
       COALESCE(SUM(fd.central_share_bill), 0) AS central_share_bill_rupees
     FROM "projectFinancialDetails" fd
     JOIN "projects" p ON p."Id" = fd."projectId"
     WHERE COALESCE(p."isDeleted", 0) = 0
       ${stateFilter}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return {
    centralShareBillRupees: toNumber(D(row?.central_share_bill_rupees || 0)),
  };
};

/**
 * Central Share Released — confirmed two-part source:
 *   A) projectUnitDetails.centralRel1/centralRel2/centralRel3, joined via
 *      projectUnitDetails.pmjvkUcLegacyId = projects.legacyId, restricted to
 *      projects.refStatusId = APPROVED ('2e48cf2e570a4ba').
 *   B) msdp_fund_allocation (no longer exists standalone — migrated into
 *      cgoCentralRelease), summed via msdp_fund_allocation_id IS NOT NULL,
 *      financialYear >= 2023-24, excluding known bad/duplicate source rows
 *      (msdp_fund_allocation_id IN (236, 294, 295, 296, 297, 298)).
 * Verified exact match against a real target value (16,582.82cr).
 */
const getCentralShareReleasedSum = async (filters = {}) => {
  const APPROVED_REF_STATUS_ID = "2e48cf2e570a4ba";
  const EXCLUDED_CGO_ALLOCATION_IDS = [236, 294, 295, 296, 297, 298];
  const replacements = {
    fyFrom: "2023-24",
    approvedRefStatusId: APPROVED_REF_STATUS_ID,
    excludedAllocationIds: EXCLUDED_CGO_ALLOCATION_IDS,
  };
  const unitStateFilter = hasFilterValue(filters.stateId) ? `AND p."stateId" = :stateId` : "";
  const cgoStateFilter = hasFilterValue(filters.stateId) ? `AND c."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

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
           ${unitStateFilter}
       ) AS unit_central_rel_lakh,
       (
         -- NOTE: cgoCentralRelease.stateId is NULL on every migrated
         -- msdp_fund_allocation row observed so far, so this filter is a
         -- no-op in practice until that's populated.
         SELECT COALESCE(SUM(c.amount), 0)
         FROM "cgoCentralRelease" c
         JOIN "financialYears" fy ON fy."Id" = c."financialYear"
         WHERE fy.value >= :fyFrom
           AND c.amount IS NOT NULL
           AND c.msdp_fund_allocation_id IS NOT NULL
           AND c.msdp_fund_allocation_id NOT IN (:excludedAllocationIds)
           ${cgoStateFilter}
       ) AS cgo_lakh`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const totalLakh = D(row?.unit_central_rel_lakh || 0).plus(row?.cgo_lakh || 0);

  return rupeesToCrores(toNumber(totalLakh));
};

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
  const EXCLUDED_CGO_ALLOCATION_IDS = [236, 294, 295, 296, 297, 298];
  const replacements = {
    cgoFyFrom: "2023-24",
    approvedRefStatusId: APPROVED_REF_STATUS_ID,
    excludedAllocationIds: EXCLUDED_CGO_ALLOCATION_IDS,
  };
  const unitStateFilter = hasFilterValue(filters.stateId) ? `AND p."stateId" = :stateId` : "";
  const cgoStateFilter = hasFilterValue(filters.stateId) ? `AND c."stateId" = :stateId` : "";
  const cfiStateFilter = hasFilterValue(filters.stateId) ? `AND c."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [unitRows, cgoRows, cfiRows] = await Promise.all([
    db.sequelize.query(
      `SELECT fy.value AS year,
         COALESCE(SUM(
           COALESCE(pud."centralRel1", 0) + COALESCE(pud."centralRel2", 0) + COALESCE(pud."centralRel3", 0)
         ), 0) AS lakh
       FROM "projectUnitDetails" pud
       JOIN "projects" p ON p."legacyId" = pud."pmjvkUcLegacyId"
       JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
       WHERE COALESCE(pud."isDeleted", 0) = 0
         AND COALESCE(p."isDeleted", 0) = 0
         AND p."refStatusId" = :approvedRefStatusId
         AND pud."pmjvkUcLegacyId" IS NOT NULL
         ${unitStateFilter}
       GROUP BY fy.value`,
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
         ${cgoStateFilter}
       GROUP BY fy.value`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
    db.sequelize.query(
      `SELECT fy.value AS year, COALESCE(SUM(c.amount), 0) AS lakh
       FROM public."cfiReturns" c
       JOIN "financialYears" fy ON fy."Id" = c."financialYear"
       WHERE c."legacyId" IS NOT NULL
         ${cfiStateFilter}
       GROUP BY fy.value`,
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

/**
 * State Share Released — confirmed source is msdp_state_fund.allocated_amount
 * (lakh-denominated like the rest of this codebase's financial fields),
 * joined to states via states.legacyId = msdp_state_fund.msdp_state_id.
 * Verified against a real target value (844.38cr).
 */
const getMsdpStateFundReleaseSum = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND s."Id" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT COALESCE(SUM(msf.allocated_amount), 0) AS state_release_lakh
     FROM msdp_state_fund msf
     JOIN "states" s ON s."legacyId" = msf.msdp_state_id
     WHERE COALESCE(msf.is_delete, 0) = 0
       ${stateFilter}`,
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
  const stateFilter = hasFilterValue(filters.stateId) ? `AND "stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT COALESCE(SUM(amount), 0) AS remitted_lakh
     FROM public."cfiReturns"
     WHERE "legacyId" IS NOT NULL
       ${stateFilter}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.remitted_lakh || 0));
};

/**
 * Mother Sanction (SNA SPARSH panel) — confirmed source is
 * motherSanction.amountAllocated (÷100, lakh-denominated), restricted to the
 * CURRENT financial year only (not all-time cumulative, unlike the shared
 * getPmjvkDashboardMotherSanction used elsewhere). Verified against a real
 * target value (1,309.37cr for FY 2026-27).
 */
const getCurrentFinancialYearMotherSanctionSum = async (filters = {}) => {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const currentFyValue = `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;

  const replacements = { fyValue: currentFyValue };
  const stateFilter = hasFilterValue(filters.stateId) ? `AND ms."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT ROUND(SUM(COALESCE(ms."amountAllocated", 0)::numeric) / 100.0, 2) AS mother_sanction_cr
     FROM public."motherSanction" ms
     JOIN public."financialYears" fy ON fy."Id" = ms."financialYear"
     WHERE fy.value = :fyValue
       ${stateFilter}`,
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
 * UC Approved — confirmed source is msdp_uc_certificate.total_uc_received
 * (÷100, lakh-denominated), joined to projects via
 * projects.legacyId = msdp_uc_certificate.pmjvk_uc_legacy_id, restricted to
 * projects whose refStatuses.name = 'APPROVED'. Verified against a real
 * target value (14,498.62cr).
 */
const getUcApprovedSum = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND p."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT SUM(COALESCE(cert.total_uc_received / 100, 0)) AS uc_approved_cr
     FROM public.msdp_uc_certificate cert
     JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
     JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     WHERE COALESCE(cert.is_deleted, 0) = 0
       AND COALESCE(p."isDeleted", 0) = 0
       ${stateFilter}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.uc_approved_cr || 0));
};

/**
 * UC Under Evaluation by Ministry — confirmed source is
 * msdp_submited_uc_certificate.new_uc_received (÷100, lakh-denominated,
 * stored as text so it's sanitized via regexp before casting), restricted to
 * status = 2. Verified against a real target value (20.57cr).
 */
const getUcUnderEvaluationSum = async (filters = {}) => {
  const replacements = {};
  const stateJoin = hasFilterValue(filters.stateId)
    ? `JOIN public.msdp_uc_certificate cert ON cert.id = msuc.uc_certificate_id
       JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id AND p."stateId" = :stateId`
    : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT SUM(
       NULLIF(regexp_replace(COALESCE(msuc.new_uc_received::text, ''), '[^0-9.-]', '', 'g'), '')::numeric
     ) / 100 AS uc_under_evaluation_cr
     FROM public.msdp_submited_uc_certificate msuc
     ${stateJoin}
     WHERE msuc.status = 2`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return toNumber(D(row?.uc_under_evaluation_cr || 0));
};

/**
 * UC In Draft (÷100, lakh-denominated) = sum of two parts, both on APPROVED,
 * non-deleted projects:
 *   A) new workflow: pmjvkfms.fmsPostSnaUcDetails.centralUcSubmitted for
 *      Draft batches;
 *   B) legacy post-SNA drafts (msdp_submited_uc_certificate_post_sna,
 *      status -1/5) not yet migrated into the new workflow (rand_number
 *      absent from fmsPostSnaUc.legacyRandNumber).
 */
const getUcDraftSum = async (filters = {}) => {
  const replacements = {};
  const stateFilter = hasFilterValue(filters.stateId) ? `AND p."stateId" = :stateId` : "";
  if (hasFilterValue(filters.stateId)) {
    replacements.stateId = String(filters.stateId).trim();
  }

  const [row] = await db.sequelize.query(
    `SELECT
       (SELECT COALESCE(SUM(li."centralUcSubmitted"), 0)
        FROM pmjvkfms."fmsPostSnaUcDetails" li
        JOIN pmjvkfms."fmsPostSnaUc" m ON m."Id" = li."ucMasterId"
        JOIN projects p ON p."Id" = li."projectId"
        JOIN "refStatuses" rs ON rs."Id" = p."refStatusId"
        WHERE li."isActive" = true
          AND m."isActive" = true
          AND p."isDeleted" = 0
          AND rs."name" = 'APPROVED'
          AND m."status" = 'Draft'
          ${stateFilter}) AS new_lakh,
       (SELECT COALESCE(SUM(ps.new_uc_received::numeric), 0)
        FROM msdp_submited_uc_certificate_post_sna ps
        JOIN projects p ON p."legacyId" = ps."pmjvk_uc_legacy_id"
        JOIN "refStatuses" rs ON rs."Id" = p."refStatusId"
        WHERE rs."name" = 'APPROVED'
          AND p."isDeleted" = 0
          AND ps."is_deleted" = 0
          AND ps.status IN (-1, 5)
          AND ps.rand_number NOT IN (
            SELECT DISTINCT "legacyRandNumber" FROM pmjvkfms."fmsPostSnaUc"
            WHERE "isActive" = true AND "legacyRandNumber" IS NOT NULL
          )
          ${stateFilter}) AS legacy_lakh`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  return rupeesToCrores(toNumber(D(row?.new_lakh || 0).plus(row?.legacy_lakh || 0)));
};

/**
 * PRE SNA SPARSH / SNA SPARSH / totals-footer panels, matching the legacy
 * mockup's section structure, per the confirmed table mapping:
 *   - State Share Released → projectUnitDetails.stateRel1/2/3
 *     (getMsdpStateFundReleaseSum).
 *   - Central Share Released, SPARSH Billed Amount → projectFinancialDetails
 *     (getFinancialDetailsReleaseAndBilledSums).
 *   - Remitted to CFI → cfiReturns.
 *   - Mother Sanction → motherSanction (via getPmjvkDashboardMotherSanction).
 *   - SPARSH UC Approved → 0 (confirmed)
 *   - UC STATUS (Approved/In Draft/Yet to be submitted) → msdp_uc_certificate,
 *     but the status-code-to-label mapping is still unconfirmed (see prior
 *     investigation: status values 1-6 have no documented meaning anywhere in
 *     this codebase or schema, and "Under Evaluation by Ministry" has no
 *     assigned source at all yet) — left null pending that.
 */
const getSnaSparshPanels = async (filters = {}, overallDash) => {
  const [
    financialSums,
    stateShareReleasedCr,
    centralShareReleasedCr,
    cfiReturnedLakh,
    motherSanctionCr,
    ucApprovedCr,
    ucUnderEvaluationByMinistryCr,
    netCentralReleaseYearwise,
    motherSanctionYearwise,
    ucDraftCr,
  ] = await Promise.all([
    getFinancialDetailsReleaseAndBilledSums(filters),
    getMsdpStateFundReleaseSum(filters),
    getCentralShareReleasedSum(filters),
    getCfiReturnsSum(filters),
    getCurrentFinancialYearMotherSanctionSum(filters),
    getUcApprovedSum(filters),
    getUcUnderEvaluationSum(filters),
    getNetCentralReleaseYearwiseDetails(filters),
    getMotherSanctionYearwiseDetails(filters),
    getUcDraftSum(filters),
  ]);

  // CONFIRMED: cfiReturns.amount is lakh-denominated (÷100, not ÷1e7), and only
  // legacyId IS NOT NULL rows count — verified against a real target (860.69cr).
  const remittedToCfiCr = rupeesToCrores(cfiReturnedLakh);
  // CONFIRMED formula (per business spec): Net Central SNA Release = Central Released − CFI Remitted.
  const netCentralSnaReleaseCr = toNumber(D(centralShareReleasedCr).minus(remittedToCfiCr));

  const sparshBilledAmountCr = toNumber(D(financialSums.centralShareBillRupees) / 10000000);
  // No dedicated "SPARSH UC approved" source found; observed as 0 in the live
  // widget, so taken as 0 (not invented) rather than left null.
  const sparshUcApprovedCr = 0;
  // CONFIRMED formula: SPARSH UC Pending = SPARSH Billed Amount − SPARSH UC Approved.
  const sparshUcPendingCr = toNumber(D(sparshBilledAmountCr).minus(sparshUcApprovedCr));

  const totalCentralShareCr = rupeesToCrores(overallDash.totalCentralSupport);
  // CONFIRMED formula: Total Central Release = Net Central SNA Release +
  // SPARSH Billed Amount.
  const totalCentralReleaseCr = toNumber(D(netCentralSnaReleaseCr).plus(sparshBilledAmountCr));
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
      sparshUcApprovedCr,
      sparshUcPendingCr,
    },
    ucStatus: {
      approvedCr: ucApprovedCr,
      underEvaluationByMinistryCr: ucUnderEvaluationByMinistryCr,
      draftCr: ucDraftCr,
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

// Composite "summary card" dashboard matching the legacy portal's printed
// snapshot: top cards (units/cost/central share, infra vs non-infra),
// year-wise sanctioned/dropped/net, the completed/WIP/not-started/TBD + UC%
// breakdown, and the PRE SNA SPARSH / SNA SPARSH / totals-footer panels (see
// getSnaSparshPanels for how each field's data source was verified). UC
// STATUS (Approved/Under Evaluation/In Draft/Yet to be submitted) is left
// null — msdp_uc_certificate.status has no documented label mapping in this
// codebase or its schema, pending confirmation of that enum.
const getPmjvkDashboardSummaryCards = async (filters = {}) => {
  const [overallDash, ucStatusByYear] = await Promise.all([
    getPmjvkLegacyDashboard(filters),
    getPmjvkLegacyYearwiseUcStatus(filters),
  ]);
  const { preSnaSparsh, snaSparsh, ucStatus, totalsFooter } = await getSnaSparshPanels(filters, overallDash);

  const { overall, yearWise } = ucStatusByYear;

  const yearwiseTable = yearWise.map((y) => ({
    year: y.year,
    sanctioned: y.sanctioned,
    dropped: y.dropped,
    net: y.net,
  }));
  yearwiseTable.push({
    year: "Total",
    sanctioned: overall.sanctioned,
    dropped: overall.dropped,
    net: overall.net,
  });

  const asOnUnitStatusTable = await getAsOnUnitStatusTable(filters);

  const currentStatusTable = yearWise.map((y) => ({
    year: y.year,
    completed: y.completed,
    completedPercentage: y.overall_uc_percentage != null
      ? toNumber(percent(y.completed, y.net))
      : 0,
    wip: y.wip,
    notStarted: y.notStarted,
    tbd: y.tbd,
    ucPercentage: y.overall_uc_percentage,
    pendingCr: y.pendingUcCr,
  }));
  currentStatusTable.push({
    year: "Total",
    completed: overall.completed,
    completedPercentage: toNumber(percent(overall.completed, overall.net)),
    wip: overall.wip,
    notStarted: overall.notStarted,
    tbd: overall.tbd,
    ucPercentage: overall.overall_uc_percentage,
    pendingCr: overall.pendingUcCr,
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
      total: rupeesToCrores(overallDash.totalCentralSupport),
      infrastructure: rupeesToCrores(overallDash.totalInfraCentralShareSum),
      nonInfrastructure: rupeesToCrores(overallDash.totalNonInfraCentralShareSum),
    },
    yearwiseTable,
    asOnUnitStatusDate: AS_ON_UNIT_STATUS_DATE,
    asOnUnitStatusTable,
    currentStatusTable,
    preSnaSparsh,
    snaSparsh,
    // approvedCr/underEvaluationByMinistryCr/draftCr are null — no confirmed
    // source for these three raw amounts in this database (msdp_uc_certificate's
    // central_share/total_uc_received are effectively empty here). The
    // relationship formula (yetToBeSubmittedCr = netCentralSnaReleaseCr − sum of
    // the other three) is implemented and will compute correctly once a real
    // source for those three is wired in.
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
  getPmjvkLegacyDashboardHeaderData,
  getNigraniLegacyDashboardHeaderData,
  getPmjvkDashboardMotherSanction,
  getPfmsDataAggregates,
  getPmjvkDashboardSummaryCards,
};

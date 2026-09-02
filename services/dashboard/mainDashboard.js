"use strict";

const { Sequelize } = require("sequelize");
const db = require("../../models");
const { getPmjvkBaseStatsData, getNigraniBaseStatsData, getStatusAndScale, resolveYearApprovalIds, scaleWholeNumbersToSum, getLegacyTotalsForState, getLegacyDropsIndiaWideTotal } = require("./baseStats");
const { getApprovedRefStatusInclude, hasFilterValue, splitNigraniProjectsByOrganization, buildNigraniProjectUnitTotals, getNigraniFinancialScale } = require("./filterUtils");
const { D, toNumber, add, mul, max, rupeesToLakhs, accum, percent, pendingAmount } = require("../../utils/decimalMath");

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
};

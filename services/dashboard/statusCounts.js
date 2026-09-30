"use strict";

const { filter } = require("pdfkit");
const db = require("../../models");
const { getPmjvkBaseStatsData, getNigraniBaseStatsData, getStatusAndScale, resolveYearApprovalIds, scaleWholeNumbersToSum, getLegacyTotalsByState } = require("./baseStats");
const { hasFilterValue, nigraniGeotaggedUnitWhere, nigraniSourcedUnitWhere, isNigraniStateOrganization, splitNigraniProjectsByOrganization, buildNigraniProjectUnitTotals, getNigraniFinancialScale } = require("./filterUtils");
const { D, toNumber, add, div, rupeesToLakhs, accum, percent, pendingAmount, toFixedNumber } = require("../../utils/decimalMath");

// Non-infra sub-item classification, ported from the legacy portal's hardcoded
// ref_sub_items_id list (pmjvk_uc_legacy.ref_sub_items_id). Migrated projects carry this
// as projects.projectSubTypeId -> projectSubTypes.legacyId (see refSubItemsLegacyId in baseStats.js).
// A project only counts as non-infra when it's BOTH in that sub-item list AND not flagged
// 'infra' by the legacy portal's own type column (projects.infrastructureType) — see the
// matching comment in mainDashboard.js for why the override applies.
const NON_INFRA_LEGACY_SUB_ITEM_IDS = new Set([121, 118, 56, 61, 113, 117, 116, 40, 60, 55, 7, 129]);
const isNonInfraProject = (p) =>
  NON_INFRA_LEGACY_SUB_ITEM_IDS.has(parseInt(p.refSubItemsLegacyId, 10)) &&
  String(p.infrastructureType || "").toLowerCase() !== "infra";

const mapAttachmentInstance = (att) => {
  if (!att) return null;
  return {
    Id: att.Id,
    entityId: att.entityId,
    entityType: att.entityType,
    attachmentType: att.attachmentType,
    name: att.name,
    path: att.path
  };
};

/* ─────────────────────────────────────────────
   Geotagged Breakdowns helper functions
───────────────────────────────────────────── */
const buildEntityByIdMap = (entities) => {
  const entityById = new Map();
  for (const entity of entities) {
    entityById.set(entity.Id, entity);
  }
  return entityById;
};

const resolveEntityById = (entityId, entityById) => {
  if (!entityId) return null;
  const found = entityById.get(entityId);
  return {
    id: found?.Id || entityId,
    name: found?.name || null,
  };
};

const aggregateGeotaggedBreakdown = async (projects, allEntities, isDistrict = false) => {
  const entityMap = new Map();
  const entityById = buildEntityByIdMap(allEntities);

  for (const p of projects) {
    const total = parseFloat(p.nUnits || 0) - parseFloat(p.droppedUnits || 0);
    const geoTagged = parseFloat(p.geotaggedUnits || 0);
    const fieldOfficerAssigned = parseFloat(p.fieldOfficerAssigned || 0);

    const resolvedId = isDistrict ? p.districtId : p.stateId;
    const resolvedEntity = resolveEntityById(resolvedId, entityById);
    const entityId = resolvedEntity?.id || null;
    const entityName = resolvedEntity?.name || null;

     if (!entityId) continue;
      const key = entityId;
      if (!entityMap.has(key)) {
        entityMap.set(key, {
          id: entityId,
          name: entityName,
          geoTagged: 0,
          total: 0,
          fieldOfficerAssigned: 0,
        });
      }

      const acc = entityMap.get(key);
      acc.geoTagged += Math.min(geoTagged, Math.max(total, 0));
      acc.total += Math.max(total, 0);
      acc.fieldOfficerAssigned += Math.min(fieldOfficerAssigned, Math.max(total, 0));
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;

  const mappedList = Array.from(entityMap.values()).map((entity) => {
    const geoTagged = entity.geoTagged;
    const total = entity.total;
    const nonGeoTagged = Math.max(0, total - geoTagged);
    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = entity.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;

    const baseObj = {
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

    if (isDistrict) {
      baseObj.districtId = entity.id;
      baseObj.districtName = entity.name;
    } else {
      baseObj.stateId = entity.id;
      baseObj.stateName = entity.name;
    }

    return baseObj;
  });

  mappedList.sort((a, b) => {
    const nameA = isDistrict ? a.districtName : a.stateName;
    const nameB = isDistrict ? b.districtName : b.stateName;
    if (nameA === "Unknown") return 1;
    if (nameB === "Unknown") return -1;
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
      totalFieldOfficerNotAssigned,
      percentageFieldOfficerAssigned: overallPercentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned: overallPercentageFieldOfficerNotAssigned,
    },
    [isDistrict ? "districtWise" : "stateWise"]: mappedList,
  };
};

const sortByNameUnknownLast = (aName, bName) => {
  if (aName === "Unknown") return 1;
  if (bName === "Unknown") return -1;
  return String(aName || "").localeCompare(String(bName || ""));
};

const sortNigraniStateWiseByStateName = (list = []) => {
  list.sort((a, b) => sortByNameUnknownLast(a.stateName, b.stateName));
  return list;
};

const sortNigraniCgoWiseByOrganization = (list = []) => {
  list.sort((a, b) => sortByNameUnknownLast(a.organization, b.organization));
  return list;
};

const createEmptyNigraniUnitStatusCounts = () => ({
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
});

const readNigraniUnitStatusCountsFromProject = (p = {}) => ({
  completed: parseInt(p.completedNigraniUnits || 0, 10),
  wip: parseInt(p.wipNigraniUnits || 0, 10),
  notStarted: parseInt(p.notStartedNigraniUnits || 0, 10),
  newStatus: parseInt(p.newNigraniUnits || 0, 10),
  completedGeotagged: parseInt(p.completedGeotaggedNigraniUnits || 0, 10),
  wipGeotagged: parseInt(p.wipGeotaggedNigraniUnits || 0, 10),
  notStartedGeotagged: parseInt(p.notStartedGeotaggedNigraniUnits || 0, 10),
  newGeotagged: parseInt(p.newGeotaggedNigraniUnits || 0, 10),
  completedNonGeotagged: parseInt(p.completedNonGeotaggedNigraniUnits || 0, 10),
  wipNonGeotagged: parseInt(p.wipNonGeotaggedNigraniUnits || 0, 10),
  notStartedNonGeotagged: parseInt(p.notStartedNonGeotaggedNigraniUnits || 0, 10),
  newNonGeotagged: parseInt(p.newNonGeotaggedNigraniUnits || 0, 10),
});

const addNigraniUnitStatusCounts = (target, source = {}) => {
  target.completed += source.completed || 0;
  target.wip += source.wip || 0;
  target.notStarted += source.notStarted || 0;
  target.newStatus += source.newStatus || 0;
  target.completedGeotagged += source.completedGeotagged || 0;
  target.wipGeotagged += source.wipGeotagged || 0;
  target.notStartedGeotagged += source.notStartedGeotagged || 0;
  target.newGeotagged += source.newGeotagged || 0;
  target.completedNonGeotagged += source.completedNonGeotagged || 0;
  target.wipNonGeotagged += source.wipNonGeotagged || 0;
  target.notStartedNonGeotagged += source.notStartedNonGeotagged || 0;
  target.newNonGeotagged += source.newNonGeotagged || 0;
  return target;
};

const buildNigraniStatusCountsPayload = (counts = {}) => ({
  Completed: counts.completed || 0,
  WIP: counts.wip || 0,
  "Not Started": counts.notStarted || 0,
  New: counts.newStatus || 0,
  geoTaggedStatusCounts: {
    Completed: counts.completedGeotagged || 0,
    WIP: counts.wipGeotagged || 0,
    "Not Started": counts.notStartedGeotagged || 0,
    New: counts.newGeotagged || 0,
  },
  nonGeoTaggedStatusCounts: {
    Completed: counts.completedNonGeotagged || 0,
    WIP: counts.wipNonGeotagged || 0,
    "Not Started": counts.notStartedNonGeotagged || 0,
    New: counts.newNonGeotagged || 0,
  },
});

const readNigraniUnitStatusCountsFromPayload = (statusCounts = {}) => ({
  completed: statusCounts.Completed || 0,
  wip: statusCounts.WIP || 0,
  notStarted: statusCounts["Not Started"] || 0,
  newStatus: statusCounts.New || 0,
  completedGeotagged: statusCounts.geoTaggedStatusCounts?.Completed || 0,
  wipGeotagged: statusCounts.geoTaggedStatusCounts?.WIP || 0,
  notStartedGeotagged: statusCounts.geoTaggedStatusCounts?.["Not Started"] || 0,
  newGeotagged: statusCounts.geoTaggedStatusCounts?.New || 0,
  completedNonGeotagged: statusCounts.nonGeoTaggedStatusCounts?.Completed || 0,
  wipNonGeotagged: statusCounts.nonGeoTaggedStatusCounts?.WIP || 0,
  notStartedNonGeotagged: statusCounts.nonGeoTaggedStatusCounts?.["Not Started"] || 0,
  newNonGeotagged: statusCounts.nonGeoTaggedStatusCounts?.New || 0,
});

const buildGeotaggedBreakdownOverall = (
  totalGeoTagged,
  totalNonGeoTagged,
  totalFieldOfficerAssigned,
  statusCountsAcc = null
) => {
  const overallTotal = totalGeoTagged + totalNonGeoTagged;
  const totalFieldOfficerNotAssigned = Math.max(0, overallTotal - totalFieldOfficerAssigned);
  const overall = {
    totalGeoTaggedUnits: totalGeoTagged,
    totalNonGeoTaggedUnits: totalNonGeoTagged,
    totalUnits: overallTotal,
    totalEligibleForGeotagging: overallTotal,
    percentageGeoTagged:
      overallTotal > 0 ? Number(((totalGeoTagged / overallTotal) * 100).toFixed(2)) : 0,
    percentageNonGeoTagged:
      overallTotal > 0 ? Number(((totalNonGeoTagged / overallTotal) * 100).toFixed(2)) : 0,
    totalFieldOfficerAssignedUnits: totalFieldOfficerAssigned,
    totalFieldOfficerNotAssigned,
    percentageFieldOfficerAssigned:
      overallTotal > 0
        ? Number(((totalFieldOfficerAssigned / overallTotal) * 100).toFixed(2))
        : 0,
    percentageFieldOfficerNotAssigned:
      overallTotal > 0
        ? Number(((totalFieldOfficerNotAssigned / overallTotal) * 100).toFixed(2))
        : 0,
  };
  if (statusCountsAcc) {
    overall.statusCounts = buildNigraniStatusCountsPayload(statusCountsAcc);
  }
  return overall;
};

const mergeGeotaggedBreakdownOveralls = (a = {}, b = {}) => {
  const totalGeoTagged =
    Number(a.totalGeoTaggedUnits || 0) + Number(b.totalGeoTaggedUnits || 0);
  const totalNonGeoTagged =
    Number(a.totalNonGeoTaggedUnits || 0) + Number(b.totalNonGeoTaggedUnits || 0);
  const totalFieldOfficerAssigned =
    Number(a.totalFieldOfficerAssignedUnits || 0) +
    Number(b.totalFieldOfficerAssignedUnits || 0);
  const statusCountsAcc = createEmptyNigraniUnitStatusCounts();
  addNigraniUnitStatusCounts(
    statusCountsAcc,
    readNigraniUnitStatusCountsFromPayload(a.statusCounts)
  );
  addNigraniUnitStatusCounts(
    statusCountsAcc,
    readNigraniUnitStatusCountsFromPayload(b.statusCounts)
  );
  return buildGeotaggedBreakdownOverall(
    totalGeoTagged,
    totalNonGeoTagged,
    totalFieldOfficerAssigned,
    statusCountsAcc
  );
};

const aggregateNigraniGeotaggedBreakdown = async (
  projects,
  allEntities,
  isDistrict = false
) => {
  const entityMap = new Map();
  const entityById = buildEntityByIdMap(allEntities);

  for (const p of projects) {
    const geoTagged = parseFloat(p.geotaggedUnits || 0);
    const nonGeoTagged = parseFloat(p.nonGeotaggedUnits || 0);
    const total = geoTagged + nonGeoTagged;
    const fieldOfficerAssigned = parseFloat(p.fieldOfficerAssigned || 0);

    const resolvedId = isDistrict ? p.districtId : p.stateId;
    const resolvedEntity = resolveEntityById(resolvedId, entityById);
    const entityId = resolvedEntity?.id || null;
    const entityName = resolvedEntity?.name || null;

    if (!entityId) continue;

    const key = entityId;
    if (!entityMap.has(key)) {
      entityMap.set(key, {
        id: entityId,
        name: entityName,
        geoTagged: 0,
        nonGeoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
        statusCounts: createEmptyNigraniUnitStatusCounts(),
      });
    }

    const acc = entityMap.get(key);
    acc.geoTagged += geoTagged;
    acc.nonGeoTagged += nonGeoTagged;
    acc.total += total;
    acc.fieldOfficerAssigned += Math.min(fieldOfficerAssigned, Math.max(total, 0));
    addNigraniUnitStatusCounts(acc.statusCounts, readNigraniUnitStatusCountsFromProject(p));
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;
  const overallStatusCounts = createEmptyNigraniUnitStatusCounts();

  const mappedList = Array.from(entityMap.values()).map((entity) => {
    const total = entity.total;
    const geoTagged = entity.geoTagged;
    const nonGeoTagged = entity.nonGeoTagged;

    const percentageGeoTagged = total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0;
    const percentageNonGeoTagged = total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0;
    const fieldOfficerAssigned = entity.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
    const percentageFieldOfficerAssigned = total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0;
    const percentageFieldOfficerNotAssigned = total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0;

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;
    addNigraniUnitStatusCounts(overallStatusCounts, entity.statusCounts);

    const baseObj = {
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged,
      percentageNonGeoTagged,
      percentageFieldOfficerAssigned,
      percentageFieldOfficerNotAssigned,
      statusCounts: buildNigraniStatusCountsPayload(entity.statusCounts),
    };

    if (isDistrict) {
      baseObj.districtId = entity.id;
      baseObj.districtName = entity.name;
    } else {
      baseObj.stateId = entity.id;
      baseObj.stateName = entity.name;
    }

    return baseObj;
  });

  mappedList.sort((a, b) => {
    if (isDistrict) {
      return sortByNameUnknownLast(a.districtName, b.districtName);
    }
    return sortByNameUnknownLast(a.stateName, b.stateName);
  });

  return {
    overall: buildGeotaggedBreakdownOverall(
      totalGeoTagged,
      totalNonGeoTagged,
      totalFieldOfficerAssigned,
      overallStatusCounts
    ),
    [isDistrict ? "districtWise" : "stateWise"]: mappedList,
  };
};

/** Group Nigrani geotag stats by CGO / non-state organization name. */
const aggregateNigraniCgoGeotaggedBreakdown = (projects = []) => {
  const orgMap = new Map();

  for (const p of projects) {
    const orgName = String(p.organization || "").trim() || "Unknown";
    const geoTagged = parseFloat(p.geotaggedUnits || 0);
    const nonGeoTagged = parseFloat(p.nonGeotaggedUnits || 0);
    const total = geoTagged + nonGeoTagged;
    const fieldOfficerAssigned = parseFloat(p.fieldOfficerAssigned || 0);

    if (!orgMap.has(orgName)) {
      orgMap.set(orgName, {
        organization: orgName,
        geoTagged: 0,
        nonGeoTagged: 0,
        total: 0,
        fieldOfficerAssigned: 0,
        statusCounts: createEmptyNigraniUnitStatusCounts(),
      });
    }

    const acc = orgMap.get(orgName);
    acc.geoTagged += geoTagged;
    acc.nonGeoTagged += nonGeoTagged;
    acc.total += total;
    acc.fieldOfficerAssigned += Math.min(fieldOfficerAssigned, Math.max(total, 0));
    addNigraniUnitStatusCounts(acc.statusCounts, readNigraniUnitStatusCountsFromProject(p));
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;
  const overallStatusCounts = createEmptyNigraniUnitStatusCounts();

  const cgoWise = Array.from(orgMap.values()).map((entity) => {
    const total = entity.total;
    const geoTagged = entity.geoTagged;
    const nonGeoTagged = entity.nonGeoTagged;
    const fieldOfficerAssigned = entity.fieldOfficerAssigned;
    const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);

    totalGeoTagged += geoTagged;
    totalNonGeoTagged += nonGeoTagged;
    totalFieldOfficerAssigned += fieldOfficerAssigned;
    addNigraniUnitStatusCounts(overallStatusCounts, entity.statusCounts);

    return {
      organization: entity.organization,
      geoTagged,
      nonGeoTagged,
      fieldOfficerAssigned,
      fieldOfficerNotAssigned,
      total,
      percentageGeoTagged: total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0,
      percentageNonGeoTagged: total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0,
      percentageFieldOfficerAssigned:
        total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0,
      percentageFieldOfficerNotAssigned:
        total > 0 ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2)) : 0,
      statusCounts: buildNigraniStatusCountsPayload(entity.statusCounts),
    };
  });

  sortNigraniCgoWiseByOrganization(cgoWise);

  return {
    overall: buildGeotaggedBreakdownOverall(
      totalGeoTagged,
      totalNonGeoTagged,
      totalFieldOfficerAssigned,
      overallStatusCounts
    ),
    cgoWise,
  };
};

/* ─────────────────────────────────────────────
   Exported Breakdown / Status Count Functions
───────────────────────────────────────────── */

const getPmjvkLegacyDashboardSectorWise = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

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

  for (const p of projects) {
    const { matchesFilter, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

    const rawKey = (p.sectorName || "").toUpperCase().trim();
    let sectorId = p.sectorId || null;
    let sectorName = p.sectorName || "Unknown";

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
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0,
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

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const effectiveUnits = nUnits - droppedUnits;
    const completedUnits = parseFloat(p.unitsCompleted || 0);

    const isNonInfra = isNonInfraProject(p);

    const acc = aggregatedMap.get(key);
    acc.totalProjects += effectiveUnits;
    accum(acc, "totalGeoTaggedUnits", p.geotaggedUnits || 0, scale);
    accum(acc, "totalNonGeoTaggedUnits", p.nonGeoTaggedUnits || 0, scale);
    accum(acc, "centralSupportSum", p.centralSupport || 0, scale);
    accum(acc, "totalUnitsCompleted", completedUnits, scale);
    accum(acc, "totalEffectiveUnits", effectiveUnits, scale);
    accum(acc, "totalProjectCost", p.totalProjectCost || 0, scale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, scale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, scale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, scale);
    accum(acc, "totalProjectCostForUnits", p.totalProjectCost || 0, scale);
    if (isNonInfra) {
      accum(acc, "totalNonInfraProjectCostSumForUnits", p.totalProjectCost || 0, scale);
    } else {
      accum(acc, "totalInfraProjectCostSumForUnits", p.totalProjectCost || 0, scale);
    }
    accum(acc, "totalCentralSupport", p.centralSupport || 0, scale);
    accum(acc, "totalCentralSupportForUnits", p.centralSupport || 0, scale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, scale);
    accum(acc, "totalStateSupportForUnits", p.stateSupport || 0, scale);
    accum(acc, "totalCentralUcReceivedSum", p.totalCentralUcReceived || 0, scale);
  }

  const allProjectsCount = Array.from(aggregatedMap.values()).reduce((sum, r) => sum + r.totalProjects, 0);

  const sectorWiseProgress = Array.from(aggregatedMap.values()).map((acc) => {
    const totalProjectsPercentage = toNumber(percent(acc.totalProjects, allProjectsCount));
    const physicalProgressPercent = toNumber(percent(acc.totalUnitsCompleted, acc.totalEffectiveUnits));
    const financialProgressPercent = toNumber(percent(acc.totalCentralUcReceivedSum, acc.totalCentralSupport));

    return {
      sectorId: acc.sectorId,
      sectorName: acc.sectorName,
      totalProjects: acc.totalProjects,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
      totalProjectsPercentage,
      centralSupportSum: toNumber(acc.centralSupportSum),
      totalUnitsCompleted: toNumber(acc.totalUnitsCompleted),
      totalEffectiveUnits: toNumber(acc.totalEffectiveUnits),
      financialProgressPercent,
      physicalProgressPercent,
      totalProjectCost: toNumber(acc.totalProjectCost),
      centralShareBill: toNumber(acc.centralShareBill),
      stateShareBill: toNumber(acc.stateShareBill),
      totalBilledAmount: toNumber(acc.totalBilledAmount),
      totalProjectCostForUnits: toNumber(acc.totalProjectCostForUnits),
      totalInfraProjectCostSumForUnits: toNumber(acc.totalInfraProjectCostSumForUnits),
      totalNonInfraProjectCostSumForUnits: toNumber(acc.totalNonInfraProjectCostSumForUnits),
      totalCentralSupport: toNumber(acc.totalCentralSupport),
      totalCentralSupportForUnits: toNumber(acc.totalCentralSupportForUnits),
      totalStateSupport: toNumber(acc.totalStateSupport),
      totalStateSupportForUnits: toNumber(acc.totalStateSupportForUnits),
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
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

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

  for (const p of stateProjects) {
    const rawKey = (p.sectorName || "").toUpperCase().trim();
    let sectorId = p.sectorId || null;
    let sectorName = p.sectorName || "Unknown";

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
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0,
        totalProjectCostForUnits: 0,
        totalInfraProjectCostSumForUnits: 0,
        totalNonInfraProjectCostSumForUnits: 0,
        totalCentralSupport: 0,
        totalCentralSupportForUnits: 0,
        totalStateSupport: 0,
        totalStateSupportForUnits: 0,
        totalCentralUcReceivedSum: 0,
        unitStatusCounts: createEmptyNigraniUnitStatusCounts(),
      });
    }

    const financialScale = getNigraniFinancialScale(p, projectUnitTotals);
    const totalNigUnits = parseInt(p.totalNigraniUnits || 0, 10);
    const completedNigUnits = parseInt(p.completedNigraniUnits || 0, 10);
    const geotagged = parseInt(p.geotaggedUnits || 0, 10);
    const nonGeotagged = parseInt(p.nonGeotaggedUnits || 0, 10);

    const isNonInfra = isNonInfraProject(p);

    const acc = aggregatedMap.get(key);
    acc.totalProjects += totalNigUnits;
    acc.totalGeoTaggedUnits += geotagged;
    acc.totalNonGeoTaggedUnits += nonGeotagged;
    accum(acc, "centralSupportSum", p.centralSupport || 0, financialScale);
    acc.totalUnitsCompleted += completedNigUnits;
    acc.totalEffectiveUnits += totalNigUnits;
    accum(acc, "totalProjectCost", p.totalProjectCost || 0, financialScale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, financialScale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, financialScale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, financialScale);
    accum(acc, "totalProjectCostForUnits", p.totalProjectCost || 0, financialScale);
    if (isNonInfra) {
      accum(acc, "totalNonInfraProjectCostSumForUnits", p.totalProjectCost || 0, financialScale);
    } else {
      accum(acc, "totalInfraProjectCostSumForUnits", p.totalProjectCost || 0, financialScale);
    }
    accum(acc, "totalCentralSupport", p.centralSupport || 0, financialScale);
    accum(acc, "totalCentralSupportForUnits", p.centralSupport || 0, financialScale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, financialScale);
    accum(acc, "totalStateSupportForUnits", p.stateSupport || 0, financialScale);
    accum(acc, "totalCentralUcReceivedSum", p.totalCentralUcReceived || 0, financialScale);
    addNigraniUnitStatusCounts(acc.unitStatusCounts, readNigraniUnitStatusCountsFromProject(p));
  }

  const allProjectsCount = Array.from(aggregatedMap.values()).reduce((sum, r) => sum + r.totalProjects, 0);
  const overallStatusCounts = createEmptyNigraniUnitStatusCounts();

  const sectorWiseProgress = Array.from(aggregatedMap.values()).map((acc) => {
    const totalProjectsPercentage = toNumber(percent(acc.totalProjects, allProjectsCount));
    const physicalProgressPercent = toNumber(percent(acc.totalUnitsCompleted, acc.totalEffectiveUnits));
    const financialProgressPercent = toNumber(percent(acc.totalCentralUcReceivedSum, acc.totalCentralSupport));

    return {
      sectorId: acc.sectorId,
      sectorName: acc.sectorName,
      totalProjects: acc.totalProjects,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
      totalProjectsPercentage,
      centralSupportSum: toNumber(acc.centralSupportSum),
      totalUnitsCompleted: toNumber(acc.totalUnitsCompleted),
      totalEffectiveUnits: toNumber(acc.totalEffectiveUnits),
      financialProgressPercent,
      physicalProgressPercent,
      totalProjectCost: toNumber(acc.totalProjectCost),
      centralShareBill: toNumber(acc.centralShareBill),
      stateShareBill: toNumber(acc.stateShareBill),
      totalBilledAmount: toNumber(acc.totalBilledAmount),
      totalProjectCostForUnits: toNumber(acc.totalProjectCostForUnits),
      totalInfraProjectCostSumForUnits: toNumber(acc.totalInfraProjectCostSumForUnits),
      totalNonInfraProjectCostSumForUnits: toNumber(acc.totalNonInfraProjectCostSumForUnits),
      totalCentralSupport: toNumber(acc.totalCentralSupport),
      totalCentralSupportForUnits: toNumber(acc.totalCentralSupportForUnits),
      totalStateSupport: toNumber(acc.totalStateSupport),
      totalStateSupportForUnits: toNumber(acc.totalStateSupportForUnits),
      statusCounts: buildNigraniStatusCountsPayload(acc.unitStatusCounts),
      _unitStatusCounts: acc.unitStatusCounts,
    };
  });

  const stateOverallAcc = createEmptyNigraniStatusAcc();
  for (const p of stateProjects) {
    accumulateNigraniStatusRow(
      stateOverallAcc,
      p,
      getNigraniFinancialScale(p, projectUnitTotals)
    );
  }
  const stateOverall = mapNigraniStatusAccToRow(stateOverallAcc);
  const cgoResult = aggregateNigraniCgoStatusCounts(
    cgoProjects,
    projectUnitTotals
  );

  // overall includes every unit (even Unknown sector); the list still hides Unknown rows.
  const sectorOverall = sectorWiseProgress.reduce(
    (acc, s) => {
      acc.totalProjects += s.totalProjects;
      acc.totalGeoTaggedUnits += s.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += s.totalNonGeoTaggedUnits;
      acc.totalUnitsCompleted += s.totalUnitsCompleted;
      acc.totalEffectiveUnits += s.totalEffectiveUnits;
      acc.totalProjectCost += s.totalProjectCost;
      acc.centralShareBill += s.centralShareBill;
      acc.stateShareBill += s.stateShareBill;
      acc.totalBilledAmount += s.totalBilledAmount;
      acc.totalProjectCostForUnits += s.totalProjectCostForUnits;
      acc.totalInfraProjectCostSumForUnits += s.totalInfraProjectCostSumForUnits;
      acc.totalNonInfraProjectCostSumForUnits += s.totalNonInfraProjectCostSumForUnits;
      acc.totalCentralSupport += s.totalCentralSupport;
      acc.totalCentralSupportForUnits += s.totalCentralSupportForUnits;
      acc.totalStateSupport += s.totalStateSupport;
      acc.totalStateSupportForUnits += s.totalStateSupportForUnits;
      acc.centralSupportSum += s.centralSupportSum;
      addNigraniUnitStatusCounts(overallStatusCounts, s._unitStatusCounts);
      return acc;
    },
    {
      totalProjects: 0,
      totalGeoTaggedUnits: 0,
      totalNonGeoTaggedUnits: 0,
      totalUnitsCompleted: 0,
      totalEffectiveUnits: 0,
      totalProjectCost: 0,
      centralShareBill: 0,
      stateShareBill: 0,
      totalBilledAmount: 0,
      totalProjectCostForUnits: 0,
      totalInfraProjectCostSumForUnits: 0,
      totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0,
      totalCentralSupportForUnits: 0,
      totalStateSupport: 0,
      totalStateSupportForUnits: 0,
      centralSupportSum: 0,
    }
  );
  sectorOverall.statusCounts = buildNigraniStatusCountsPayload(overallStatusCounts);

  const filteredProgress = sectorWiseProgress.filter(s => s.sectorId !== null);
  filteredProgress.sort((a, b) => b.totalProjectCost - a.totalProjectCost);

  for (const row of sectorWiseProgress) {
    delete row._unitStatusCounts;
  }

  return {
    totalProjects: stateOverall.totalProjects + cgoResult.cgoOverall.totalProjects,
    overall: reduceNigraniStatusOverall([stateOverall, cgoResult.cgoOverall]),
    stateOverall,
    cgoOverall: cgoResult.cgoOverall,
    sectorWiseProgress: filteredProgress,
    // Keep sector-shaped overall for state bucket (backward-compatible field).
    sectorOverall,
    cgoWise: cgoResult.cgoWise,
  };
};

const createEmptyStateAcc = (stateName, stateId) => ({
  stateName,
  stateId,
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
  centralShareBill: 0,
  stateShareBill: 0,
  totalBilledAmount: 0,
  totalCentralSupport: 0,
  totalStateSupport: 0,
  totalCentralUcReceived: 0,
  totalStateUcReceived: 0,
});

const getPmjvkLegacyStatewiseStatusCounts = async (filters = {}) => {
  const yearApprovalIds = await resolveYearApprovalIds(filters);
  const [projects, legacyTotalsByState] = await Promise.all([
    getPmjvkBaseStatsData(filters),
    getLegacyTotalsByState(yearApprovalIds),
  ]);

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const stateById = buildEntityByIdMap(allStates);

  const stateMap = new Map();

  // A state's totals should reflect state-executed projects only — Central Government
  // Organization (CGO) projects (e.g. Kendriya Vidyalaya Sangathan, CCRUM) physically
  // located in the state but centrally administered/funded don't belong in its total.
  // Skip this exclusion when the caller explicitly asked for a specific organization.
  const excludeCgoProjects = !hasFilterValue(filters.organization);

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    const { matchesFilter, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

    const resolvedStateId = p.stateId || null;
    if (!resolvedStateId) continue;

    const resolvedEntity = resolveEntityById(resolvedStateId, stateById);
    const resolvedStateName = resolvedEntity?.name || "Unknown";

    const key = resolvedStateId;
    if (!stateMap.has(key)) {
      stateMap.set(key, createEmptyStateAcc(resolvedStateName, resolvedStateId));
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const actualDroppedUnits = parseFloat(p.unitDroppedUnits ?? p.droppedUnits ?? 0);
    const effectiveUnits = nUnits - droppedUnits;
    const completedUnits = parseFloat(p.unitsCompleted || 0);
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const isComplete = (nUnits === (completedUnits + droppedUnits));
    const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

    const acc = stateMap.get(key);
    acc.totalProjects += effectiveUnits;
    if (physicalStatus === 'Complete') {
      acc.completedProjects += effectiveUnits;
    } else {
      // completedUnits can be stale/inconsistent for a fully (or partially) dropped
      // project — never let a project's own completed count exceed its own active
      // (non-dropped) unit count, or completedProjects can end up exceeding totalProjects.
      acc.completedProjects += Math.min(completedUnits, Math.max(0, effectiveUnits));
    }
    acc.wipProjects += wipUnits;
    acc.notStartedProjects += notStartedUnits;
    accum(acc, "totalGeoTaggedUnits", p.geotaggedUnits || 0, scale);
    accum(acc, "totalNonGeoTaggedUnits", p.nonGeoTaggedUnits || 0, scale);
    acc.totalDroppedUnits += actualDroppedUnits;
    accum(acc, "totalCentralRelease", p.totalCentralRelease || 0, scale);
    accum(acc, "totalProjectCost", p.totalProjectCost || 0, scale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, scale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, scale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, scale);
    accum(acc, "totalCentralSupport", p.centralSupport || 0, scale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, scale);
    accum(acc, "totalCentralUcReceived", p.totalCentralUcReceived || 0, scale);
    accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, scale);
  }

  // A state can have pre-migration legacy data but zero matching current PMS projects
  // for this filter combo (e.g. isMsdp restricting the year window) — without this, such
  // a state would silently disappear from stateWise instead of surfacing its legacy totals.
  // Only backfill at state granularity: skip when drilling into a district/organization,
  // which the legacy snapshot table can't be sliced by.
  const canBackfillLegacyOnlyStates = !hasFilterValue(filters.districtId) && !hasFilterValue(filters.organization);
  if (canBackfillLegacyOnlyStates) {
    for (const stateCode of Object.keys(legacyTotalsByState)) {
      if (hasFilterValue(filters.stateId) && String(filters.stateId) !== String(stateCode)) continue;
      if (stateMap.has(stateCode)) continue;

      const resolvedEntity = resolveEntityById(stateCode, stateById);
      const resolvedStateName = resolvedEntity?.name || "Unknown";
      stateMap.set(stateCode, createEmptyStateAcc(resolvedStateName, stateCode));
    }
  }

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const totalCentralUcPending = toFixedNumber(pendingAmount(acc.totalCentralSupport, acc.totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(acc.totalStateSupport, acc.totalStateUcReceived));

    const central_share_utilization_percentage = toNumber(percent(acc.totalCentralUcReceived, acc.totalCentralSupport));
    const state_share_utilization_percentage = toNumber(percent(acc.totalStateUcReceived, acc.totalStateSupport));

    const legacy = legacyTotalsByState[acc.stateId] || {
      totalLegacyUnits: 0,
      totalLegacyDrops: 0,
      netLegacyActiveUnits: 0,
    };

    // Reconcile totalProjects/completedProjects/wipProjects/notStartedProjects (which feed
    // the map hover tooltip's "Total Projects / Completed / Pending") against the
    // authoritative legacy snapshot, same as the single-state dashboard tiles. Only valid
    // at state granularity with no status drill-down, which the snapshot can't slice by.
    const canReconcile =
      !hasFilterValue(filters.districtId) &&
      !hasFilterValue(filters.organization) &&
      !hasFilterValue(filters.status);

    let finalTotalProjects = acc.totalProjects;
    let finalCompletedProjects = acc.completedProjects;
    let finalWipProjects = acc.wipProjects;
    let finalNotStartedProjects = acc.notStartedProjects;
    let finalTotalDroppedUnits = acc.totalDroppedUnits;

    if (canReconcile && legacyTotalsByState[acc.stateId]) {
      const [scaledCompleted, scaledWip, scaledNotStarted] = scaleWholeNumbersToSum(
        [acc.completedProjects, acc.wipProjects, acc.notStartedProjects],
        legacy.netLegacyActiveUnits
      );

      finalTotalProjects = legacy.netLegacyActiveUnits;
      finalCompletedProjects = scaledCompleted;
      finalWipProjects = scaledWip;
      finalNotStartedProjects = scaledNotStarted;
      finalTotalDroppedUnits = legacy.totalLegacyDrops;
    }

    return {
      stateName: acc.stateName,
      stateId: acc.stateId,
      totalProjects: finalTotalProjects,
      completedProjects: finalCompletedProjects,
      wipProjects: finalWipProjects,
      notStartedProjects: finalNotStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
      totalDroppedUnits: finalTotalDroppedUnits,
      totalCentralRelease: Number(acc.totalCentralRelease.toFixed(2)),
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      centralShareBill: Number(acc.centralShareBill.toFixed(2)),
      stateShareBill: Number(acc.stateShareBill.toFixed(2)),
      totalBilledAmount: Number(acc.totalBilledAmount.toFixed(2)),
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
      total_legacy_units: legacy.totalLegacyUnits,
      total_legacy_drops: legacy.totalLegacyDrops,
      net_legacy_active_units: legacy.netLegacyActiveUnits,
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
      acc.centralShareBill = Number((acc.centralShareBill + s.centralShareBill).toFixed(2));
      acc.stateShareBill = Number((acc.stateShareBill + s.stateShareBill).toFixed(2));
      acc.totalBilledAmount = Number((acc.totalBilledAmount + s.totalBilledAmount).toFixed(2));
      acc.totalProjectCostForUnits = Number((acc.totalProjectCostForUnits + s.totalProjectCostForUnits).toFixed(2));
      acc.totalInfraProjectCostSumForUnits = Number((acc.totalInfraProjectCostSumForUnits + s.totalInfraProjectCostSumForUnits).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + s.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number((acc.totalCentralSupportForUnits + s.totalCentralSupportForUnits).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + s.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number((acc.totalStateSupportForUnits + s.totalStateSupportForUnits).toFixed(2));
      acc.total_central_uc_received = Number((acc.total_central_uc_received + s.total_central_uc_received).toFixed(2));
      acc.total_state_uc_received = Number((acc.total_state_uc_received + s.total_state_uc_received).toFixed(2));
      acc.total_legacy_units += s.total_legacy_units;
      acc.total_legacy_drops += s.total_legacy_drops;
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalGeoTaggedUnits: 0, totalNonGeoTaggedUnits: 0, totalDroppedUnits: 0, totalCentralRelease: 0, totalProjectCost: 0,
      centralShareBill: 0, stateShareBill: 0, totalBilledAmount: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
      total_legacy_units: 0, total_legacy_drops: 0,
    }
  );

  overall.total_central_uc_pending = toFixedNumber(pendingAmount(overall.totalCentralSupport, overall.total_central_uc_received));
  overall.total_state_uc_pending = toFixedNumber(pendingAmount(overall.totalStateSupport, overall.total_state_uc_received));
  overall.central_share_utilization_percentage = toNumber(percent(overall.total_central_uc_received, overall.totalCentralSupport));
  overall.state_share_utilization_percentage = toNumber(percent(overall.total_state_uc_received, overall.totalStateSupport));
  overall.net_legacy_active_units = overall.total_legacy_units - overall.total_legacy_drops;

  return {
    overall,
    stateWise,
  };
};

const createEmptyNigraniStatusAcc = (identity = {}) => ({
  ...identity,
  totalProjects: 0,
  completedProjects: 0,
  wipProjects: 0,
  notStartedProjects: 0,
  newProjects: 0,
  overdueProjects: 0,
  totalGeoTaggedUnits: 0,
  totalNonGeoTaggedUnits: 0,
  totalDroppedUnits: 0,
  totalCentralRelease: 0,
  totalProjectCost: 0,
  centralShareBill: 0,
  stateShareBill: 0,
  totalBilledAmount: 0,
  totalCentralSupport: 0,
  totalStateSupport: 0,
  totalCentralUcReceived: 0,
  totalStateUcReceived: 0,
  unitStatusCounts: createEmptyNigraniUnitStatusCounts(),
});

const accumulateNigraniStatusRow = (acc, p, financialScale = 1) => {
  acc.totalProjects += parseInt(p.totalNigraniUnits || 0, 10);
  acc.completedProjects += parseInt(p.completedNigraniUnits || 0, 10);
  acc.wipProjects += parseInt(p.wipNigraniUnits || 0, 10);
  acc.notStartedProjects += parseInt(p.notStartedNigraniUnits || 0, 10);
  acc.newProjects += parseInt(p.newNigraniUnits || 0, 10);
  acc.totalGeoTaggedUnits += parseInt(p.geotaggedUnits || 0, 10);
  acc.totalNonGeoTaggedUnits += parseInt(p.nonGeotaggedUnits || 0, 10);
  acc.totalDroppedUnits += parseInt(p.droppedUnits || 0, 10);
  accum(acc, "totalCentralRelease", p.totalCentralRelease || 0, financialScale);
  accum(acc, "totalProjectCost", p.totalProjectCost || 0, financialScale);
  accum(acc, "centralShareBill", p.centralShareBill || 0, financialScale);
  accum(acc, "stateShareBill", p.stateShareBill || 0, financialScale);
  accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, financialScale);
  accum(acc, "totalCentralSupport", p.centralSupport || 0, financialScale);
  accum(acc, "totalStateSupport", p.stateSupport || 0, financialScale);
  accum(acc, "totalCentralUcReceived", p.totalCentralUcReceived || 0, financialScale);
  accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, financialScale);
  addNigraniUnitStatusCounts(acc.unitStatusCounts, readNigraniUnitStatusCountsFromProject(p));
};

const mapNigraniStatusAccToRow = (acc, identityFields = {}) => {
  const totalCentralUcPending = toFixedNumber(pendingAmount(acc.totalCentralSupport, acc.totalCentralUcReceived));
  const totalStateUcPending = toFixedNumber(pendingAmount(acc.totalStateSupport, acc.totalStateUcReceived));
  const central_share_utilization_percentage = toNumber(percent(acc.totalCentralUcReceived, acc.totalCentralSupport));
  const state_share_utilization_percentage = toNumber(percent(acc.totalStateUcReceived, acc.totalStateSupport));

  return {
    ...identityFields,
    totalProjects: acc.totalProjects,
    completedProjects: acc.completedProjects,
    wipProjects: acc.wipProjects,
    notStartedProjects: acc.notStartedProjects,
    newProjects: acc.newProjects,
    overdueProjects: 0,
    totalGeoTaggedUnits: acc.totalGeoTaggedUnits,
    totalNonGeoTaggedUnits: acc.totalNonGeoTaggedUnits,
    totalDroppedUnits: acc.totalDroppedUnits,
    totalCentralRelease: Number(acc.totalCentralRelease.toFixed(2)),
    totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
    centralShareBill: Number(acc.centralShareBill.toFixed(2)),
    stateShareBill: Number(acc.stateShareBill.toFixed(2)),
    totalBilledAmount: Number(acc.totalBilledAmount.toFixed(2)),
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
    statusCounts: buildNigraniStatusCountsPayload(acc.unitStatusCounts),
  };
};

const reduceNigraniStatusOverall = (rows = []) => {
  const statusCountsAcc = createEmptyNigraniUnitStatusCounts();
  const overall = rows.reduce(
    (acc, s) => {
      acc.totalProjects += s.totalProjects;
      acc.completedProjects += s.completedProjects;
      acc.wipProjects += s.wipProjects;
      acc.notStartedProjects += s.notStartedProjects;
      acc.newProjects += s.newProjects || 0;
      acc.totalGeoTaggedUnits += s.totalGeoTaggedUnits;
      acc.totalNonGeoTaggedUnits += s.totalNonGeoTaggedUnits;
      acc.totalDroppedUnits += s.totalDroppedUnits;
      acc.totalCentralRelease = Number((acc.totalCentralRelease + s.totalCentralRelease).toFixed(2));
      acc.totalProjectCost = Number((acc.totalProjectCost + s.totalProjectCost).toFixed(2));
      acc.centralShareBill = Number((acc.centralShareBill + s.centralShareBill).toFixed(2));
      acc.stateShareBill = Number((acc.stateShareBill + s.stateShareBill).toFixed(2));
      acc.totalBilledAmount = Number((acc.totalBilledAmount + s.totalBilledAmount).toFixed(2));
      acc.totalProjectCostForUnits = Number(
        (acc.totalProjectCostForUnits + s.totalProjectCostForUnits).toFixed(2)
      );
      acc.totalInfraProjectCostSumForUnits = Number(
        (acc.totalInfraProjectCostSumForUnits + s.totalInfraProjectCostSumForUnits).toFixed(2)
      );
      acc.totalCentralSupport = Number((acc.totalCentralSupport + s.totalCentralSupport).toFixed(2));
      acc.totalCentralSupportForUnits = Number(
        (acc.totalCentralSupportForUnits + s.totalCentralSupportForUnits).toFixed(2)
      );
      acc.totalStateSupport = Number((acc.totalStateSupport + s.totalStateSupport).toFixed(2));
      acc.totalStateSupportForUnits = Number(
        (acc.totalStateSupportForUnits + s.totalStateSupportForUnits).toFixed(2)
      );
      acc.total_central_uc_received = Number(
        (acc.total_central_uc_received + s.total_central_uc_received).toFixed(2)
      );
      acc.total_state_uc_received = Number(
        (acc.total_state_uc_received + s.total_state_uc_received).toFixed(2)
      );
      addNigraniUnitStatusCounts(
        statusCountsAcc,
        readNigraniUnitStatusCountsFromPayload(s.statusCounts)
      );
      return acc;
    },
    {
      totalProjects: 0,
      completedProjects: 0,
      wipProjects: 0,
      notStartedProjects: 0,
      newProjects: 0,
      overdueProjects: 0,
      totalGeoTaggedUnits: 0,
      totalNonGeoTaggedUnits: 0,
      totalDroppedUnits: 0,
      totalCentralRelease: 0,
      totalProjectCost: 0,
      centralShareBill: 0,
      stateShareBill: 0,
      totalBilledAmount: 0,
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

  overall.total_central_uc_pending = toFixedNumber(
    pendingAmount(overall.totalCentralSupport, overall.total_central_uc_received)
  );
  overall.total_state_uc_pending = toFixedNumber(
    pendingAmount(overall.totalStateSupport, overall.total_state_uc_received)
  );
  overall.central_share_utilization_percentage = toNumber(
    percent(overall.total_central_uc_received, overall.totalCentralSupport)
  );
  overall.state_share_utilization_percentage = toNumber(
    percent(overall.total_state_uc_received, overall.totalStateSupport)
  );
  overall.statusCounts = buildNigraniStatusCountsPayload(statusCountsAcc);

  return overall;
};

const aggregateNigraniStatewiseStatusCounts = (
  projects,
  allStates,
  projectUnitTotals = null
) => {
  const stateById = buildEntityByIdMap(allStates);
  const stateMap = new Map();
  const unitTotals =
    projectUnitTotals || buildNigraniProjectUnitTotals(projects);

  for (const p of projects) {
    const resolvedStateId = p.stateId || null;
    if (!resolvedStateId) continue;

    const resolvedEntity = resolveEntityById(resolvedStateId, stateById);
    const resolvedStateName = resolvedEntity?.name || "Unknown";
    const key = resolvedStateId;

    if (!stateMap.has(key)) {
      stateMap.set(
        key,
        createEmptyNigraniStatusAcc({
          stateName: resolvedStateName,
          stateId: resolvedStateId,
        })
      );
    }

    accumulateNigraniStatusRow(
      stateMap.get(key),
      p,
      getNigraniFinancialScale(p, unitTotals)
    );
  }

  const stateWise = sortNigraniStateWiseByStateName(
    Array.from(stateMap.values()).map((acc) =>
      mapNigraniStatusAccToRow(acc, {
        stateName: acc.stateName,
        stateId: acc.stateId,
      })
    )
  );

  return {
    stateOverall: reduceNigraniStatusOverall(stateWise),
    stateWise,
  };
};

const aggregateNigraniCgoStatusCounts = (
  projects = [],
  projectUnitTotals = null
) => {
  const orgMap = new Map();
  const unitTotals =
    projectUnitTotals || buildNigraniProjectUnitTotals(projects);

  for (const p of projects) {
    const orgName = String(p.organization || "").trim() || "Unknown";
    if (!orgMap.has(orgName)) {
      orgMap.set(orgName, createEmptyNigraniStatusAcc({ organization: orgName }));
    }

    accumulateNigraniStatusRow(
      orgMap.get(orgName),
      p,
      getNigraniFinancialScale(p, unitTotals)
    );
  }

  const cgoWise = sortNigraniCgoWiseByOrganization(
    Array.from(orgMap.values()).map((acc) =>
      mapNigraniStatusAccToRow(acc, { organization: acc.organization })
    )
  );

  return {
    cgoOverall: reduceNigraniStatusOverall(cgoWise),
    cgoWise,
  };
};

const getNigraniLegacyStatewiseStatusCounts = async (filters = {}) => {
  // Filters (stateId, organization, year, …) applied in base stats first.
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  // Totals across all org rows so mixed State/CGO projects prorate financials once.
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const stateResult = aggregateNigraniStatewiseStatusCounts(
    stateProjects,
    allStates,
    projectUnitTotals
  );
  const cgoResult = aggregateNigraniCgoStatusCounts(
    cgoProjects,
    projectUnitTotals
  );

  return {
    overall: reduceNigraniStatusOverall([
      stateResult.stateOverall,
      cgoResult.cgoOverall,
    ]),
    stateOverall: stateResult.stateOverall,
    cgoOverall: cgoResult.cgoOverall,
    stateWise: stateResult.stateWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const getPmjvkLegacyDistrictwiseStatusCounts = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });

  const districtById = buildEntityByIdMap(allDistricts);

  const districtMap = new Map();

  // A district is always scoped to one state, so like the statewise breakdown, its total
  // should exclude Central Government Organization (CGO) projects (centrally administered,
  // not state/district-executed) — unless a specific organization was explicitly requested.
  const excludeCgoProjects = !hasFilterValue(filters.organization);

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    const { matchesFilter, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

    const resolvedDistrictId = p.districtId || null;
    if (!resolvedDistrictId) continue;

    const resolvedEntity = resolveEntityById(resolvedDistrictId, districtById);
    const resolvedDistrictName = resolvedEntity?.name || "Unknown";

    const key = resolvedDistrictId;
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
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const effectiveUnits = nUnits - droppedUnits;
    const completedUnits = parseFloat(p.unitsCompleted || 0);
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const isComplete = (nUnits === (completedUnits + droppedUnits));
    const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

    const acc = districtMap.get(key);
    acc.totalProjects += effectiveUnits;
    if (physicalStatus === 'Complete') {
      acc.completedProjects += effectiveUnits;
    } else {
      // completedUnits can be stale/inconsistent for a fully (or partially) dropped
      // project — never let a project's own completed count exceed its own active
      // (non-dropped) unit count, or completedProjects can end up exceeding totalProjects.
      acc.completedProjects += Math.min(completedUnits, Math.max(0, effectiveUnits));
    }
    acc.wipProjects += wipUnits;
    acc.notStartedProjects += notStartedUnits;
    accum(acc, "totalGeoTaggedUnits", p.geotaggedUnits || 0, scale);
    accum(acc, "totalNonGeoTaggedUnits", p.nonGeoTaggedUnits || 0, scale);
    accum(acc, "totalProjectCost", p.totalProjectCost || 0, scale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, scale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, scale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, scale);
    accum(acc, "totalCentralSupport", p.centralSupport || 0, scale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, scale);
    accum(acc, "totalCentralUcReceived", p.totalCentralUcReceived || 0, scale);
    accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, scale);
  }

  const districtWise = Array.from(districtMap.values()).map((acc) => {
    const totalCentralUcPending = toFixedNumber(pendingAmount(acc.totalCentralSupport, acc.totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(acc.totalStateSupport, acc.totalStateUcReceived));

    const central_share_utilization_percentage = toNumber(percent(acc.totalCentralUcReceived, acc.totalCentralSupport));
    const state_share_utilization_percentage = toNumber(percent(acc.totalStateUcReceived, acc.totalStateSupport));

    return {
      districtName: acc.districtName,
      districtId: acc.districtId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
      totalProjectCost: Number(acc.totalProjectCost.toFixed(2)),
      centralShareBill: Number(acc.centralShareBill.toFixed(2)),
      stateShareBill: Number(acc.stateShareBill.toFixed(2)),
      totalBilledAmount: Number(acc.totalBilledAmount.toFixed(2)),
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
      acc.centralShareBill = Number((acc.centralShareBill + d.centralShareBill).toFixed(2));
      acc.stateShareBill = Number((acc.stateShareBill + d.stateShareBill).toFixed(2));
      acc.totalBilledAmount = Number((acc.totalBilledAmount + d.totalBilledAmount).toFixed(2));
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
      centralShareBill: 0, stateShareBill: 0, totalBilledAmount: 0,
      totalProjectCostForUnits: 0, totalInfraProjectCostSumForUnits: 0, totalNonInfraProjectCostSumForUnits: 0,
      totalCentralSupport: 0, totalCentralSupportForUnits: 0, totalStateSupport: 0, totalStateSupportForUnits: 0,
      total_central_uc_received: 0, total_state_uc_received: 0,
    }
  );

  overall.total_central_uc_pending = toFixedNumber(pendingAmount(overall.totalCentralSupport, overall.total_central_uc_received));
  overall.total_state_uc_pending = toFixedNumber(pendingAmount(overall.totalStateSupport, overall.total_state_uc_received));
  overall.central_share_utilization_percentage = toNumber(percent(overall.total_central_uc_received, overall.totalCentralSupport));
  overall.state_share_utilization_percentage = toNumber(percent(overall.total_state_uc_received, overall.totalStateSupport));

  return {
    overall,
    districtWise,
  };
};

const getNigraniLegacyDistrictwiseStatusCounts = async (filters = {}) => {
  // Filters first, then split into state vs CGO overalls/lists.
  // groupByUnitDistrict: bucket by unitDetails.districtId (not projects.districtId).
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
    groupByUnitDistrict: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const districtById = buildEntityByIdMap(allDistricts);
  const districtMap = new Map();

  for (const p of stateProjects) {
    const resolvedDistrictId = p.districtId || null;
    if (!resolvedDistrictId) continue;

    const resolvedEntity = resolveEntityById(resolvedDistrictId, districtById);
    const resolvedDistrictName = resolvedEntity?.name || "Unknown";
    const key = resolvedDistrictId;

    if (!districtMap.has(key)) {
      districtMap.set(
        key,
        createEmptyNigraniStatusAcc({
          districtName: resolvedDistrictName,
          districtId: resolvedDistrictId,
        })
      );
    }

    accumulateNigraniStatusRow(
      districtMap.get(key),
      p,
      getNigraniFinancialScale(p, projectUnitTotals)
    );
  }

  const districtWise = Array.from(districtMap.values())
    .map((acc) =>
      mapNigraniStatusAccToRow(acc, {
        districtName: acc.districtName,
        districtId: acc.districtId,
      })
    )
    .sort((a, b) => sortByNameUnknownLast(a.districtName, b.districtName));

  const stateOverall = reduceNigraniStatusOverall(districtWise);
  const cgoResult = aggregateNigraniCgoStatusCounts(
    cgoProjects,
    projectUnitTotals
  );

  return {
    overall: reduceNigraniStatusOverall([stateOverall, cgoResult.cgoOverall]),
    stateOverall,
    cgoOverall: cgoResult.cgoOverall,
    districtWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const getPmjvkLegacyYearwiseStatusCounts = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

  const yearMap = new Map();

  for (const p of projects) {
    const { matchesFilter, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

    const yearVal = p.approvalFyValue || "Unknown";

    if (filters.yearUpTo) {
      if (yearVal > filters.yearUpTo) continue;
    }
    if (filters.yearFrom) {
      if (yearVal < filters.yearFrom) continue;
    }

    if (!yearMap.has(yearVal)) {
      yearMap.set(yearVal, {
        year: yearVal,
        totalProjects: 0,
        totalDroppedUnits: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
      });
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const completedUnits = parseFloat(p.unitsCompleted || 0);
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const acc = yearMap.get(yearVal);
    accum(acc, "totalProjects", nUnits, scale);
    accum(acc, "totalDroppedUnits", droppedUnits, scale);
    accum(acc, "totalGeoTaggedUnits", p.geotaggedUnits || 0, scale);
    accum(acc, "totalNonGeoTaggedUnits", p.nonGeoTaggedUnits || 0, scale);
    // completedUnits can be stale/inconsistent for a dropped project — never let it exceed
    // this project's own gross unit count (this function tracks totalProjects as gross
    // nUnits, not net of drops), or completedProjects can end up exceeding totalProjects.
    accum(acc, "completedProjects", Math.min(completedUnits, Math.max(0, nUnits)), scale);
    accum(acc, "wipProjects", wipUnits, scale);
    accum(acc, "notStartedProjects", notStartedUnits, scale);
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    return {
      year: acc.year,
      totalProjects: toNumber(acc.totalProjects),
      totalDroppedUnits: toNumber(acc.totalDroppedUnits),
      completedProjects: toNumber(acc.completedProjects),
      wipProjects: toNumber(acc.wipProjects),
      notStartedProjects: toNumber(acc.notStartedProjects),
      overdueProjects: 0,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
    };
  });

  yearWise.sort((a, b) => {
    if (a.year === "Unknown") return 1;
    if (b.year === "Unknown") return -1;
    return b.year.localeCompare(a.year);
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
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const yearMap = new Map();

  for (const p of stateProjects) {
    const yearVal = p.approvalFyValue || "Unknown";

    if (!yearMap.has(yearVal)) {
      yearMap.set(yearVal, {
        year: yearVal,
        totalProjects: 0,
        totalDroppedUnits: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        newProjects: 0,
        unitStatusCounts: createEmptyNigraniUnitStatusCounts(),
      });
    }

    const totalNigUnits = parseInt(p.totalNigraniUnits || 0, 10);
    const completedNigUnits = parseInt(p.completedNigraniUnits || 0, 10);
    const wipNigUnits = parseInt(p.wipNigraniUnits || 0, 10);
    const notStartedNigUnits = parseInt(p.notStartedNigraniUnits || 0, 10);
    const newNigUnits = parseInt(p.newNigraniUnits || 0, 10);
    const geotagged = parseInt(p.geotaggedUnits || 0, 10);
    const nonGeotagged = parseInt(p.nonGeotaggedUnits || 0, 10);
    const dropped = parseInt(p.droppedUnits || 0, 10);

    const acc = yearMap.get(yearVal);
    acc.totalProjects += totalNigUnits;
    acc.totalDroppedUnits += dropped;
    acc.totalGeoTaggedUnits += geotagged;
    acc.totalNonGeoTaggedUnits += nonGeotagged;
    acc.completedProjects += completedNigUnits;
    acc.wipProjects += wipNigUnits;
    acc.notStartedProjects += notStartedNigUnits;
    acc.newProjects += newNigUnits;
    addNigraniUnitStatusCounts(acc.unitStatusCounts, readNigraniUnitStatusCountsFromProject(p));
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    return {
      year: acc.year,
      totalProjects: acc.totalProjects,
      totalDroppedUnits: acc.totalDroppedUnits,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      newProjects: acc.newProjects,
      overdueProjects: 0,
      totalGeoTaggedUnits: toNumber(acc.totalGeoTaggedUnits),
      totalNonGeoTaggedUnits: toNumber(acc.totalNonGeoTaggedUnits),
      statusCounts: buildNigraniStatusCountsPayload(acc.unitStatusCounts),
    };
  });

  yearWise.sort((a, b) => {
    if (a.year === "Unknown") return 1;
    if (b.year === "Unknown") return -1;
    return b.year.localeCompare(a.year);
  });

  const stateOverallAcc = createEmptyNigraniStatusAcc();
  for (const p of stateProjects) {
    accumulateNigraniStatusRow(
      stateOverallAcc,
      p,
      getNigraniFinancialScale(p, projectUnitTotals)
    );
  }
  const stateOverall = mapNigraniStatusAccToRow(stateOverallAcc);
  const cgoResult = aggregateNigraniCgoStatusCounts(
    cgoProjects,
    projectUnitTotals
  );

  return {
    overall: reduceNigraniStatusOverall([stateOverall, cgoResult.cgoOverall]),
    stateOverall,
    cgoOverall: cgoResult.cgoOverall,
    yearWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const getPmjvkLegacyStatewiseGeotaggedBreakdown = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters, { isGeotaggedBreakdown: true });
  const allStates = await db.states.findAll({ attributes: ["Id", "name"], raw: true });
  return aggregateGeotaggedBreakdown(projects, allStates, false);
};

const getPmjvkLegacyDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  const rawProjects = await getPmjvkBaseStatsData(filters, { isGeotaggedBreakdown: true });

  // A district is always scoped to one state — exclude Central Government Organization
  // (CGO) projects (centrally administered, not state/district-executed) unless a specific
  // organization was explicitly requested. This endpoint always requires stateId upstream.
  const excludeCgoProjects = !hasFilterValue(filters.organization);
  const projects = excludeCgoProjects
    ? rawProjects.filter((p) => !p.organization || ["state", "State", "STATE"].includes(String(p.organization).trim()))
    : rawProjects;

  const allDistricts = await db.districts.findAll({ attributes: ["Id", "name"], raw: true });
  return aggregateGeotaggedBreakdown(projects, allDistricts, true);
};

const getNigraniLegacyStatewiseGeotaggedBreakdown = async (filters = {}) => {
  // Filters first, then split filtered rows into state vs CGO overalls/lists.
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const stateResult = await aggregateNigraniGeotaggedBreakdown(
    stateProjects,
    allStates,
    false
  );
  const cgoResult = aggregateNigraniCgoGeotaggedBreakdown(cgoProjects);

  return {
    overall: mergeGeotaggedBreakdownOveralls(
      stateResult.overall,
      cgoResult.overall
    ),
    stateOverall: stateResult.overall,
    cgoOverall: cgoResult.overall,
    stateWise: stateResult.stateWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const getNigraniLegacyDistrictwiseGeotaggedBreakdown = async (filters = {}) => {
  // Filters first (stateId, organization, year, …), then split like statewise API:
  // districtWise = state-executed units only; cgoWise = non-state organizations.
  // groupByUnitDistrict: bucket by unitDetails.districtId (not projects.districtId).
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
    groupByUnitDistrict: true,
  });
  const districtWhere = hasFilterValue(filters.stateId)
    ? { stateId: String(filters.stateId).trim() }
    : {};
  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    where: districtWhere,
    raw: true,
  });
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const stateResult = await aggregateNigraniGeotaggedBreakdown(
    stateProjects,
    allDistricts,
    true
  );
  const cgoResult = aggregateNigraniCgoGeotaggedBreakdown(cgoProjects);

  return {
    overall: mergeGeotaggedBreakdownOveralls(
      stateResult.overall,
      cgoResult.overall
    ),
    stateOverall: stateResult.overall,
    cgoOverall: cgoResult.overall,
    districtWise: stateResult.districtWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const createEmptyNigraniGeotagAcc = () => ({
  geoTagged: 0,
  nonGeoTagged: 0,
  total: 0,
  fieldOfficerAssigned: 0,
  statusCounts: createEmptyNigraniUnitStatusCounts(),
});

const accumulateNigraniGeotagRow = (acc, p) => {
  const geoTagged = parseFloat(p.geotaggedUnits || 0);
  const nonGeoTagged = parseFloat(p.nonGeotaggedUnits || 0);
  const total = geoTagged + nonGeoTagged;
  const fieldOfficerAssigned = parseFloat(p.fieldOfficerAssigned || 0);
  acc.geoTagged += geoTagged;
  acc.nonGeoTagged += nonGeoTagged;
  acc.total += total;
  acc.fieldOfficerAssigned += Math.min(fieldOfficerAssigned, Math.max(total, 0));
  addNigraniUnitStatusCounts(acc.statusCounts, readNigraniUnitStatusCountsFromProject(p));
  return acc;
};

const finalizeNigraniGeotagEntityMetrics = (acc) => {
  const total = acc.total;
  const geoTagged = acc.geoTagged;
  const nonGeoTagged = acc.nonGeoTagged;
  const fieldOfficerAssigned = acc.fieldOfficerAssigned;
  const fieldOfficerNotAssigned = Math.max(0, total - fieldOfficerAssigned);
  return {
    geoTagged,
    nonGeoTagged,
    fieldOfficerAssigned,
    fieldOfficerNotAssigned,
    total,
    percentageGeoTagged:
      total > 0 ? Number(((geoTagged / total) * 100).toFixed(2)) : 0,
    percentageNonGeoTagged:
      total > 0 ? Number(((nonGeoTagged / total) * 100).toFixed(2)) : 0,
    percentageFieldOfficerAssigned:
      total > 0 ? Number(((fieldOfficerAssigned / total) * 100).toFixed(2)) : 0,
    percentageFieldOfficerNotAssigned:
      total > 0
        ? Number(((fieldOfficerNotAssigned / total) * 100).toFixed(2))
        : 0,
    statusCounts: buildNigraniStatusCountsPayload(acc.statusCounts),
  };
};

/**
 * Same metrics as statewise geotagged, but stateWise nests districtWise → blockWise.
 * Only state-executed rows belong in the nest; callers pass CGO separately to cgoWise.
 */
const aggregateNigraniStateDistrictBlockGeotaggedBreakdown = (
  projects = [],
  { stateById, districtById, blockById } = {}
) => {
  const stateMap = new Map();

  const ensureChild = (parentMap, key, id, name) => {
    if (!parentMap.has(key)) {
      parentMap.set(key, {
        id,
        name,
        ...createEmptyNigraniGeotagAcc(),
        children: new Map(),
      });
    }
    return parentMap.get(key);
  };

  for (const p of projects) {
    const resolvedState = resolveEntityById(p.stateId, stateById);
    if (!resolvedState?.id) continue;

    const stateNode = ensureChild(
      stateMap,
      resolvedState.id,
      resolvedState.id,
      resolvedState.name
    );
    accumulateNigraniGeotagRow(stateNode, p);

    const resolvedDistrict = resolveEntityById(p.districtId, districtById);
    const districtKey = resolvedDistrict?.id || "__unknown__";
    const districtNode = ensureChild(
      stateNode.children,
      districtKey,
      resolvedDistrict?.id || null,
      resolvedDistrict?.name || "Unknown"
    );
    accumulateNigraniGeotagRow(districtNode, p);

    const resolvedBlock = resolveEntityById(p.blockId, blockById);
    const blockKey = resolvedBlock?.id || "__unknown__";
    const blockNode = ensureChild(
      districtNode.children,
      blockKey,
      resolvedBlock?.id || null,
      resolvedBlock?.name || "Unknown"
    );
    accumulateNigraniGeotagRow(blockNode, p);
  }

  let totalGeoTagged = 0;
  let totalNonGeoTagged = 0;
  let totalFieldOfficerAssigned = 0;
  const overallStatusCounts = createEmptyNigraniUnitStatusCounts();

  const stateWise = Array.from(stateMap.values())
    .map((stateNode) => {
      totalGeoTagged += stateNode.geoTagged;
      totalNonGeoTagged += stateNode.nonGeoTagged;
      totalFieldOfficerAssigned += stateNode.fieldOfficerAssigned;
      addNigraniUnitStatusCounts(overallStatusCounts, stateNode.statusCounts);

      const districtWise = Array.from(stateNode.children.values())
        .map((districtNode) => {
          const blockWise = Array.from(districtNode.children.values())
            .map((blockNode) => ({
              ...finalizeNigraniGeotagEntityMetrics(blockNode),
              blockId: blockNode.id,
              blockName: blockNode.name,
            }))
            .sort((a, b) => sortByNameUnknownLast(a.blockName, b.blockName));

          return {
            ...finalizeNigraniGeotagEntityMetrics(districtNode),
            districtId: districtNode.id,
            districtName: districtNode.name,
            blockWise,
          };
        })
        .sort((a, b) => sortByNameUnknownLast(a.districtName, b.districtName));

      return {
        ...finalizeNigraniGeotagEntityMetrics(stateNode),
        stateId: stateNode.id,
        stateName: stateNode.name,
        districtWise,
      };
    })
    .sort((a, b) => sortByNameUnknownLast(a.stateName, b.stateName));

  return {
    overall: buildGeotaggedBreakdownOverall(
      totalGeoTagged,
      totalNonGeoTagged,
      totalFieldOfficerAssigned,
      overallStatusCounts
    ),
    stateWise,
  };
};

const getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown = async (
  filters = {}
) => {
  // Same filters as statewise geotagged; nest state → district → block for state units only.
  // State from projects.stateId; district/block from unitDetails (may differ from project).
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
    groupByUnitDistrict: true,
    groupByUnitBlock: true,
  });

  const [allStates, allDistricts, allBlocks] = await Promise.all([
    db.states.findAll({
      attributes: ["Id", "name", "stateCode"],
      raw: true,
    }),
    db.districts.findAll({
      attributes: ["Id", "name"],
      raw: true,
    }),
    db.blocks.findAll({
      attributes: ["Id", "name"],
      raw: true,
    }),
  ]);

  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const stateResult = aggregateNigraniStateDistrictBlockGeotaggedBreakdown(
    stateProjects,
    {
      stateById: buildEntityByIdMap(allStates),
      districtById: buildEntityByIdMap(allDistricts),
      blockById: buildEntityByIdMap(allBlocks),
    }
  );
  const cgoResult = aggregateNigraniCgoGeotaggedBreakdown(cgoProjects);

  return {
    overall: mergeGeotaggedBreakdownOveralls(
      stateResult.overall,
      cgoResult.overall
    ),
    stateOverall: stateResult.overall,
    cgoOverall: cgoResult.overall,
    stateWise: stateResult.stateWise,
    cgoWise: cgoResult.cgoWise,
  };
};

const getPmjvkLegacyYearwiseUcStatus = async (filters = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

  const yearMap = new Map();

  for (const p of projects) {
    const { matchesFilter, scale } = getStatusAndScale(p, filters.status);
    if (!matchesFilter) continue;

    const yearVal = p.approvalFyValue || "Unknown";

    if (!yearMap.has(yearVal)) {
      yearMap.set(yearVal, {
        year: yearVal,
        sanctioned: 0,
        dropped: 0,
        net: 0,
        wip: 0,
        notStarted: 0,
        tbd: 0,
        totalProjectCost: 0,
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalCentralUcReceivedCertOnly: 0,
        totalStateUcReceived: 0,
      });
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnits || 0);
    const effectiveUnits = nUnits - droppedUnits;
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);
    const tbdUnits = parseFloat(p.tbdUnits || 0);

    const acc = yearMap.get(yearVal);
    accum(acc, "sanctioned", nUnits, scale);
    accum(acc, "dropped", droppedUnits, scale);
    accum(acc, "net", effectiveUnits, scale);
    // Unconditional per-unit sums (matches the legacy portal's own aggregation and
    // getPmjvkLegacyDashboard's totals) — a single project can carry WIP, Not-Started, and
    // TBD units simultaneously across its different units, so gating on "project has zero
    // WIP/completed units" here silently dropped a project's NS/TBD units whenever it also
    // had WIP or completed units, undercounting TBD/NS and skewing the derived Completed total.
    acc.wip += wipUnits;
    acc.notStarted += notStartedUnits;
    acc.tbd += tbdUnits;

    accum(acc, "totalProjectCost", p.totalProjectCost || 0, scale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, scale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, scale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, scale);
    accum(acc, "totalCentralSupport", p.centralSupport || 0, scale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, scale);
    // UC "received" = certificate total + approved PMJVK bills + approved PFMS SPARSH bills
    // (see BILLS_CENTRAL_SHARE_RUPEES / PFMS_CENTRAL_SHARE_RUPEES in baseStats.js) — the bill
    // workflow is the primary UC-reconciliation path for post-2018 projects.
    accum(
      acc,
      "totalCentralUcReceived",
      add(p.certUcReceivedLakh, rupeesToLakhs(p.billsCentralShareRupees), rupeesToLakhs(p.pfmsCentralShareRupees)),
      scale
    );
    // The legacy portal's grand-total card was never updated to the bills+PFMS "FIXED"
    // formula the way its year-wise rows were — it still reflects certificate-only receipts.
    // Track that separately so the overall total can reproduce that (buggy but authoritative)
    // legacy behavior while each year row keeps the more complete, correct figure.
    accum(acc, "totalCentralUcReceivedCertOnly", p.certUcReceivedLakh || 0, scale);
    accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, scale);
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    const net = acc.net;
    const completed = Math.max(0, net - acc.wip - acc.notStarted - acc.tbd);

    const totalCentralSupport = acc.totalCentralSupport;
    const totalStateSupport = acc.totalStateSupport;
    const totalCentralUcReceived = acc.totalCentralUcReceived;
    const totalCentralUcReceivedCertOnly = acc.totalCentralUcReceivedCertOnly;
    const totalStateUcReceived = acc.totalStateUcReceived;

    const totalCentralUcPending = toFixedNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(totalStateSupport, totalStateUcReceived));

    const central_share_utilization_percentage = toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const state_share_utilization_percentage = toFixedNumber(percent(totalStateUcReceived, totalStateSupport));
    const overall_uc_percentage = toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const pendingUcCr = toFixedNumber(div(totalCentralUcPending, 100));

    return {
      year: acc.year || "Unknown",
      sanctioned: toNumber(acc.sanctioned),
      dropped: toNumber(acc.dropped),
      net: toNumber(net),
      completed: toNumber(completed),
      wip: toNumber(acc.wip),
      notStarted: toNumber(acc.notStarted),
      tbd: toNumber(acc.tbd),
      totalProjectCost: toNumber(acc.totalProjectCost),
      centralShareBill: toNumber(acc.centralShareBill),
      stateShareBill: toNumber(acc.stateShareBill),
      totalBilledAmount: toNumber(acc.totalBilledAmount),
      totalCentralSupport: toNumber(totalCentralSupport),
      totalStateSupport: toNumber(totalStateSupport),
      totalCentralUcReceived: toNumber(totalCentralUcReceived),
      totalCentralUcReceivedCertOnly: toNumber(totalCentralUcReceivedCertOnly),
      totalStateUcReceived: toNumber(totalStateUcReceived),
      totalCentralUcPending,
      totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      overall_uc_percentage,
      pendingUcCr,
    };
  });

  yearWise.sort((a, b) => {
    if (a.year === "Unknown") return 1;
    if (b.year === "Unknown") return -1;
    return a.year.localeCompare(b.year);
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
      acc.centralShareBill = Number((acc.centralShareBill + row.centralShareBill).toFixed(2));
      acc.stateShareBill = Number((acc.stateShareBill + row.stateShareBill).toFixed(2));
      acc.totalBilledAmount = Number((acc.totalBilledAmount + row.totalBilledAmount).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + row.totalCentralSupport).toFixed(2));
      acc.totalStateSupport = Number((acc.totalStateSupport + row.totalStateSupport).toFixed(2));
      acc.totalCentralUcReceived = Number((acc.totalCentralUcReceived + row.totalCentralUcReceived).toFixed(2));
      acc.totalCentralUcReceivedCertOnly = Number((acc.totalCentralUcReceivedCertOnly + row.totalCentralUcReceivedCertOnly).toFixed(2));
      acc.totalStateUcReceived = Number((acc.totalStateUcReceived + row.totalStateUcReceived).toFixed(2));
      return acc;
    },
    {
      sanctioned: 0, dropped: 0, net: 0, completed: 0, wip: 0,
      notStarted: 0, tbd: 0, totalProjectCost: 0,
      centralShareBill: 0, stateShareBill: 0, totalBilledAmount: 0,
      totalCentralSupport: 0, totalStateSupport: 0,
      totalCentralUcReceived: 0, totalCentralUcReceivedCertOnly: 0, totalStateUcReceived: 0,
    }
  );

  // The legacy portal's grand-total card was never migrated to the bills+PFMS "FIXED"
  // formula its year-wise rows use — it still reflects certificate-only UC receipts. Match
  // that (buggy but authoritative) legacy behavior for the overall total; each year row above
  // keeps the more complete, correct certificate+bills+PFMS figure.
  overall.totalCentralUcPending = toFixedNumber(pendingAmount(overall.totalCentralSupport, overall.totalCentralUcReceivedCertOnly));
  overall.totalStateUcPending = toFixedNumber(pendingAmount(overall.totalStateSupport, overall.totalStateUcReceived));
  overall.pendingUcCr = toFixedNumber(div(overall.totalCentralUcPending, 100));
  overall.central_share_utilization_percentage = toFixedNumber(percent(overall.totalCentralUcReceivedCertOnly, overall.totalCentralSupport));
  overall.state_share_utilization_percentage = toFixedNumber(percent(overall.totalStateUcReceived, overall.totalStateSupport));
  overall.overall_uc_percentage = toFixedNumber(percent(overall.totalCentralUcReceivedCertOnly, overall.totalCentralSupport));

  // 1. ucUnderEvalCr
  const activeLegacyIds = projects.map(p => p.legacyId).filter(Boolean);
  try {
    const underEvalCertificates = await db.msdpUcCertificate.findAll({
      attributes: ["central_share"],
      where: {
        is_deleted: 0,
        status: 3,
        pmjvk_uc_legacy_id: { [db.Sequelize.Op.in]: activeLegacyIds }
      },
      raw: true
    });
    const totalUnderEval = underEvalCertificates.reduce((sum, c) => add(sum, c.central_share), D(0));
    overall.ucUnderEvalCr = Number(div(totalUnderEval, 1000).toFixed(3));
  } catch (_) {
    overall.ucUnderEvalCr = 0;
  }

  // 2. msdpPendingUcCr
  try {
    let msdpPendingSum = D(0);
    for (const p of projects) {
      const fyYear = parseInt(p.approvalFyStartYear || 0, 10);
      if (!filters.stateId && fyYear > 2017) {
        continue;
      }
      msdpPendingSum = add(msdpPendingSum, pendingAmount(p.centralSupport, p.totalCentralUcReceived));
    }
    overall.msdpPendingUcCr = toFixedNumber(div(msdpPendingSum, 100));
  } catch (_) {
    overall.msdpPendingUcCr = null;
  }

  return {
    overall,
    yearWise,
  };
};

const getNigraniLegacyYearwiseUcStatus = async (filters = {}) => {
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects);

  const yearMap = new Map();

  for (const p of stateProjects) {
    const yearVal = p.approvalFyValue || "Unknown";
    const financialScale = getNigraniFinancialScale(p, projectUnitTotals);

    if (!yearMap.has(yearVal)) {
      yearMap.set(yearVal, {
        year: yearVal,
        sanctioned: 0,
        dropped: 0,
        net: 0,
        completed: 0,
        wip: 0,
        notStarted: 0,
        new: 0,
        tbd: 0,
        totalProjectCost: 0,
        centralShareBill: 0,
        stateShareBill: 0,
        totalBilledAmount: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
        unitStatusCounts: createEmptyNigraniUnitStatusCounts(),
      });
    }

    const totalNigUnits = parseInt(p.totalNigraniUnits || 0, 10);
    const completedNigUnits = parseInt(p.completedNigraniUnits || 0, 10);
    const wipNigUnits = parseInt(p.wipNigraniUnits || 0, 10);
    const notStartedNigUnits = parseInt(p.notStartedNigraniUnits || 0, 10);
    const newNigUnits = parseInt(p.newNigraniUnits || 0, 10);
    const dropped = parseInt(p.droppedUnits || 0, 10);

    const acc = yearMap.get(yearVal);
    acc.sanctioned += totalNigUnits + dropped;
    acc.dropped += dropped;
    acc.net += totalNigUnits;
    acc.completed += completedNigUnits;
    acc.wip += wipNigUnits;
    acc.notStarted += notStartedNigUnits;
    acc.new += newNigUnits;
    acc.tbd += 0;
    accum(acc, "totalProjectCost", p.totalProjectCost || 0, financialScale);
    accum(acc, "centralShareBill", p.centralShareBill || 0, financialScale);
    accum(acc, "stateShareBill", p.stateShareBill || 0, financialScale);
    accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, financialScale);
    accum(acc, "totalCentralSupport", p.centralSupport || 0, financialScale);
    accum(acc, "totalStateSupport", p.stateSupport || 0, financialScale);
    accum(acc, "totalCentralUcReceived", p.totalCentralUcReceived || 0, financialScale);
    accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, financialScale);
    addNigraniUnitStatusCounts(acc.unitStatusCounts, readNigraniUnitStatusCountsFromProject(p));
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    const totalCentralSupport = acc.totalCentralSupport;
    const totalStateSupport = acc.totalStateSupport;
    const totalCentralUcReceived = acc.totalCentralUcReceived;
    const totalStateUcReceived = acc.totalStateUcReceived;

    const totalCentralUcPending = toFixedNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(totalStateSupport, totalStateUcReceived));

    const central_share_utilization_percentage = toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const state_share_utilization_percentage = toFixedNumber(percent(totalStateUcReceived, totalStateSupport));
    const overall_uc_percentage = toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const pendingUcCr = toFixedNumber(div(totalCentralUcPending, 100));

    return {
      year: acc.year || "Unknown",
      sanctioned: acc.sanctioned,
      dropped: acc.dropped,
      net: acc.net,
      completed: acc.completed,
      wip: acc.wip,
      notStarted: acc.notStarted,
      new: acc.new,
      tbd: acc.tbd,
      totalProjectCost: toNumber(acc.totalProjectCost),
      centralShareBill: toNumber(acc.centralShareBill),
      stateShareBill: toNumber(acc.stateShareBill),
      totalBilledAmount: toNumber(acc.totalBilledAmount),
      totalCentralSupport: toNumber(totalCentralSupport),
      totalStateSupport: toNumber(totalStateSupport),
      totalCentralUcReceived: toNumber(totalCentralUcReceived),
      totalStateUcReceived: toNumber(totalStateUcReceived),
      totalCentralUcPending,
      totalStateUcPending,
      central_share_utilization_percentage,
      state_share_utilization_percentage,
      overall_uc_percentage,
      pendingUcCr,
      statusCounts: buildNigraniStatusCountsPayload(acc.unitStatusCounts),
    };
  });

  yearWise.sort((a, b) => {
    if (a.year === "Unknown") return 1;
    if (b.year === "Unknown") return -1;
    return a.year.localeCompare(b.year);
  });

  const finalizeUcOverall = (acc) => {
    const totalCentralSupport = acc.totalCentralSupport;
    const totalStateSupport = acc.totalStateSupport;
    const totalCentralUcReceived = acc.totalCentralUcReceived;
    const totalStateUcReceived = acc.totalStateUcReceived;
    const totalCentralUcPending = toFixedNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(totalStateSupport, totalStateUcReceived));
    return {
      ...acc,
      totalCentralSupport: toFixedNumber(totalCentralSupport),
      totalStateSupport: toFixedNumber(totalStateSupport),
      totalCentralUcReceived: toFixedNumber(totalCentralUcReceived),
      totalStateUcReceived: toFixedNumber(totalStateUcReceived),
      totalCentralUcPending,
      totalStateUcPending,
      pendingUcCr: toFixedNumber(div(totalCentralUcPending, 100)),
      central_share_utilization_percentage: toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport)),
      state_share_utilization_percentage: toFixedNumber(percent(totalStateUcReceived, totalStateSupport)),
      overall_uc_percentage: toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport)),
      statusCounts: buildNigraniStatusCountsPayload(acc.unitStatusCounts),
    };
  };

  const buildUcOverallFromProjects = (rows) => {
    const acc = {
      sanctioned: 0,
      dropped: 0,
      net: 0,
      completed: 0,
      wip: 0,
      notStarted: 0,
      new: 0,
      tbd: 0,
      totalProjectCost: 0,
      centralShareBill: 0,
      stateShareBill: 0,
      totalBilledAmount: 0,
      totalCentralSupport: 0,
      totalStateSupport: 0,
      totalCentralUcReceived: 0,
      totalStateUcReceived: 0,
      unitStatusCounts: createEmptyNigraniUnitStatusCounts(),
    };
    for (const p of rows) {
      const financialScale = getNigraniFinancialScale(p, projectUnitTotals);
      const totalNigUnits = parseInt(p.totalNigraniUnits || 0, 10);
      const dropped = parseInt(p.droppedUnits || 0, 10);
      acc.sanctioned += totalNigUnits + dropped;
      acc.dropped += dropped;
      acc.net += totalNigUnits;
      acc.completed += parseInt(p.completedNigraniUnits || 0, 10);
      acc.wip += parseInt(p.wipNigraniUnits || 0, 10);
      acc.notStarted += parseInt(p.notStartedNigraniUnits || 0, 10);
      acc.new += parseInt(p.newNigraniUnits || 0, 10);
      accum(acc, "totalProjectCost", p.totalProjectCost || 0, financialScale);
      accum(acc, "centralShareBill", p.centralShareBill || 0, financialScale);
      accum(acc, "stateShareBill", p.stateShareBill || 0, financialScale);
      accum(acc, "totalBilledAmount", p.totalBilledAmount || 0, financialScale);
      accum(acc, "totalCentralSupport", p.centralSupport || 0, financialScale);
      accum(acc, "totalStateSupport", p.stateSupport || 0, financialScale);
      accum(acc, "totalCentralUcReceived", p.totalCentralUcReceived || 0, financialScale);
      accum(acc, "totalStateUcReceived", p.totalStateUcReceived || 0, financialScale);
      addNigraniUnitStatusCounts(
        acc.unitStatusCounts,
        readNigraniUnitStatusCountsFromProject(p)
      );
    }
    return finalizeUcOverall(acc);
  };

  const mergeUcOveralls = (a, b) => {
    const unitStatusCounts = createEmptyNigraniUnitStatusCounts();
    addNigraniUnitStatusCounts(
      unitStatusCounts,
      readNigraniUnitStatusCountsFromPayload(a.statusCounts)
    );
    addNigraniUnitStatusCounts(
      unitStatusCounts,
      readNigraniUnitStatusCountsFromPayload(b.statusCounts)
    );
    return finalizeUcOverall({
      sanctioned: toNumber(add(a.sanctioned, b.sanctioned)),
      dropped: toNumber(add(a.dropped, b.dropped)),
      net: toNumber(add(a.net, b.net)),
      completed: toNumber(add(a.completed, b.completed)),
      wip: toNumber(add(a.wip, b.wip)),
      notStarted: toNumber(add(a.notStarted, b.notStarted)),
      new: toNumber(add(a.new || 0, b.new || 0)),
      tbd: toNumber(add(a.tbd, b.tbd)),
      totalProjectCost: toFixedNumber(add(a.totalProjectCost, b.totalProjectCost)),
      centralShareBill: toFixedNumber(add(a.centralShareBill, b.centralShareBill)),
      stateShareBill: toFixedNumber(add(a.stateShareBill, b.stateShareBill)),
      totalBilledAmount: toFixedNumber(add(a.totalBilledAmount, b.totalBilledAmount)),
      totalCentralSupport: toFixedNumber(add(a.totalCentralSupport, b.totalCentralSupport)),
      totalStateSupport: toFixedNumber(add(a.totalStateSupport, b.totalStateSupport)),
      totalCentralUcReceived: toFixedNumber(add(a.totalCentralUcReceived, b.totalCentralUcReceived)),
      totalStateUcReceived: toFixedNumber(add(a.totalStateUcReceived, b.totalStateUcReceived)),
      unitStatusCounts,
    });
  };

  const stateOverall = buildUcOverallFromProjects(stateProjects);
  const cgoOverall = buildUcOverallFromProjects(cgoProjects);

  const cgoWiseMap = new Map();
  for (const p of cgoProjects) {
    const orgName = String(p.organization || "").trim() || "Unknown";
    if (!cgoWiseMap.has(orgName)) {
      cgoWiseMap.set(orgName, []);
    }
    cgoWiseMap.get(orgName).push(p);
  }
  const cgoWise = Array.from(cgoWiseMap.entries())
    .map(([organization, rows]) => ({
      organization,
      ...buildUcOverallFromProjects(rows),
    }))
    .sort((a, b) => a.organization.localeCompare(b.organization));

  return {
    overall: mergeUcOveralls(stateOverall, cgoOverall),
    stateOverall,
    cgoOverall,
    yearWise,
    cgoWise,
  };
};

/** Unit pin status — same rules as projectService.resolveUnitWorkStatusKey */
const resolveUnitMapStatus = (unit) => {
  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  const completed =
    Number(unit.noOfUnitsCompleted || 0) +
    Number(unit.noOfUnitsCompletedNotFunctional || 0) +
    Number(unit.noOfUnitsFunctional || 0);
  const wip = Number(unit.noOfUnitsWorkInProgress || 0);
  if (completed > 0) return "Completed";
  if (wip > 0) return "WIP";
  // Nigrani/geotagging: authoritative status from projectUnitDetails
  const nigraniStatus = String(unit.nigraniCurrentStatus || "").trim().toLowerCase();
  if (nigraniStatus === "completed") return "Completed";
  if (
    nigraniStatus === "wip" ||
    Number(unit.isGeotagged || 0) > 0 ||
    (unit.lat != null && unit.lng != null)  // lat/lng = field visited (consistent with getStatusAndScale geotaggedUnits)
  ) return "WIP";
  // Bhuvan geotagging: PHOTO1/PHOTO2 attachments confirm field work started
  const hasBhuvanPhoto = (unit.attachments || []).some(
    (a) => a.attachmentType === "PHOTO1" || a.attachmentType === "PHOTO2"
  );
  if (hasBhuvanPhoto) return "WIP";
  return "Not Started";
};

/** Nigrani map/list status from dedicated legacy column (not shared noOfUnits*). */
const resolveNigraniUnitMapStatus = (unit) => {
  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  const status = String(unit.nigraniCurrentStatus || "").trim().toLowerCase();
  if (status === "completed") return "Completed";
  if (status === "wip") return "WIP";
  if (status === "new") return "New";
  if (status === "notstarted") return "Not Started";
  return "Not Started";
};

const BHUVAN_ATTACH_EXISTS_SQL = `EXISTS (
  SELECT 1 FROM "attachments" __bhu
  WHERE __bhu."entityId" = "projectUnitDetails"."Id"
  AND __bhu."attachmentType" IN ('PHOTO1', 'PHOTO2')
)`;

const buildUnitStatusWhere = (statusFilter) => {
  if (!statusFilter || statusFilter === "All") return null;
  const completedExpr = `(COALESCE("projectUnitDetails"."noOfUnitsCompleted", 0) + COALESCE("projectUnitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("projectUnitDetails"."noOfUnitsFunctional", 0))`;
  const wipExpr = `COALESCE("projectUnitDetails"."noOfUnitsWorkInProgress", 0)`;
  const notDropped = `COALESCE("projectUnitDetails"."droppedUnit", 0) = 0`;
  if (statusFilter === "Completed") {
    return db.sequelize.literal(`${notDropped} AND ${completedExpr} > 0`);
  }
  if (statusFilter === "WIP") {
    // Include units with formal WIP counts OR Nigrani/geotagging/Bhuvan signals
    // lat/lng check is consistent with getStatusAndScale geotaggedUnits (lat/lng based)
    return db.sequelize.literal(
      `${notDropped} AND ${completedExpr} = 0 AND (` +
      `  ${wipExpr} > 0` +
      `  OR COALESCE("projectUnitDetails"."nigraniCurrentStatus",'') = 'wip'` +
      `  OR COALESCE("projectUnitDetails"."isGeotagged", 0) > 0` +
      `  OR ("projectUnitDetails"."lat" IS NOT NULL AND "projectUnitDetails"."lng" IS NOT NULL)` +
      `  OR ${BHUVAN_ATTACH_EXISTS_SQL}` +
      `)`
    );
  }
  if (statusFilter === "Not Started") {
    // Exclude units where any geotagging signal confirms field work has started
    return db.sequelize.literal(
      `${notDropped} AND ${completedExpr} = 0 AND ${wipExpr} = 0` +
      ` AND COALESCE("projectUnitDetails"."nigraniCurrentStatus",'') NOT IN ('wip','completed')` +
      ` AND COALESCE("projectUnitDetails"."isGeotagged", 0) = 0` +
      ` AND ("projectUnitDetails"."lat" IS NULL OR "projectUnitDetails"."lng" IS NULL)` +
      ` AND NOT ${BHUVAN_ATTACH_EXISTS_SQL}`
    );
  }

//   if (statusFilter === "Not Started") {
//   return db.sequelize.literal(
//     `${notDropped} AND ${completedExpr} = 0 AND COALESCE("projectUnitDetails"."noOfUnitsNotStarted", 0) > 0`
//   );
// }
  // Overdue has no unit-level mapping in this dashboard
  if (statusFilter === "Overdue") {
    return db.sequelize.literal("1 = 0");
  }
  return null;
};

const buildNigraniUnitStatusWhere = (statusFilter) => {
  if (!statusFilter || statusFilter === "All") return null;
  const notDropped = `COALESCE("projectUnitDetails"."droppedUnit", 0) = 0`;
  if (statusFilter === "Completed") {
    return db.sequelize.literal(
      `${notDropped} AND "projectUnitDetails"."nigraniCurrentStatus" = 'completed'`
    );
  }
  if (statusFilter === "WIP") {
    return db.sequelize.literal(
      `${notDropped} AND ("projectUnitDetails"."nigraniCurrentStatus" = 'wip' OR COALESCE("projectUnitDetails"."isGeotagged", 0) = 1) AND "projectUnitDetails"."nigraniCurrentStatus" != 'completed'`
    );
  }
  if (statusFilter === "Not Started") {
    return db.sequelize.literal(
      `${notDropped} AND "projectUnitDetails"."nigraniCurrentStatus" = 'notStarted' AND COALESCE("projectUnitDetails"."isGeotagged", 0) = 0`
    );
  }
  if (statusFilter === "New") {
    return db.sequelize.literal(
      `${notDropped} AND "projectUnitDetails"."nigraniCurrentStatus" = 'new' AND COALESCE("projectUnitDetails"."isGeotagged", 0) = 0`
    );
  }
  if (statusFilter === "Overdue") {
    return db.sequelize.literal("1 = 0");
  }
  return null;
};

const mapPmjvkUnitGeoRow = (row, projectRow = {}) => {
  const status = resolveUnitMapStatus(row);
  return {
    Id: row.Id,
    /* Prefer unitCode — unitId is often stale/mismatched in legacy data */
    unitId: row.unitCode || row.unitId || null,
    titleOrProjectName: row.titleOrProjectName,
    lat: row.lat != null ? Number(row.lat) : null,
    lng: row.lng != null ? Number(row.lng) : null,
    pincode: row.pincode != null ? Number(row.pincode) : null,
    block: row.block ? { name: row.block.name } : null,
    district: row.district ? { name: row.district.name } : null,
    state: row.state ? { name: row.state.name } : null,
    unitBlockName: row.block?.name ?? null,
    unitDistrictName: row.district?.name ?? null,
    unitStateName: row.state?.name ?? null,
    isGeoTagged: Boolean(row.lat != null && row.lng != null),
    departmentName: row.departmentName || row.organization || row.nameOfTheExecutingDepartment || null,
    address: row.address || row.completeAddress || null,
    projectDurationMonths: row.projectDurationMonths != null ? Number(row.projectDurationMonths) : null,
    noOfUnitsCompleted: Number(row.noOfUnitsCompleted || 0),
    noOfUnitsCompletedNotFunctional: Number(row.noOfUnitsCompletedNotFunctional || 0),
    noOfUnitsFunctional: Number(row.noOfUnitsFunctional || 0),
    noOfUnitsWorkInProgress: Number(row.noOfUnitsWorkInProgress || 0),
    noOfUnitsNotStarted: Number(row.noOfUnitsNotStarted || 0),
    droppedUnit: Number(row.droppedUnit || 0),
    status,
    attachments: (row.attachments || []).map(mapAttachmentInstance),
    project: {
      projectId: projectRow.legacyId || projectRow.Id,
      projectName: projectRow.projectName || row.titleOrProjectName || null,
      organization: projectRow.organization || row.organization || null,
      projectBlockName: projectRow.blockTownName || row.block?.name || null,
      projectDistrictName: projectRow.districtName || row.district?.name || null,
      projectStateName: projectRow.stateName || row.state?.name || null,
      totalProjectCost: Number(projectRow.totalProjectCost || 0),
      centralShareBill: Number(projectRow.centralShareBill || 0),
      stateShareBill: Number(projectRow.stateShareBill || 0),
      totalBilledAmount: Number(projectRow.totalBilledAmount || 0),
      status,
    },
  };
};

const getPmjvkLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = (page - 1) * size;

  // Fetch all base stats matching standard filters (incl. minCost/maxCost when set)
  const projects = await getPmjvkBaseStatsData(filters);

  // Apply project-level exclusions.
  // When status is set we still restrict to projects that can contribute that bucket,
  // then further filter individual units by unit-level progress (pin color source of truth).

  // Pre-fetch projects with any WIP activity signal not captured in pmjvk_features base stats:
  //   • isGeotagged = 1  (Nigrani CSV flag, independent of lat/lng)
  //   • nigraniCurrentStatus IN ('wip','completed')  (Nigrani legacy status)
  //   • Bhuvan photos (PHOTO1/PHOTO2 attachments)
  // Used by getStatusAndScale to correctly classify WIP vs Not Started at project level.
  let wipActivityProjectIds = null;
  const allProjectIdsList = projects.map((p) => p.Id);
  if (allProjectIdsList.length > 0) {
    const needsCheck =
      !filters.status ||
      filters.status === "All" ||
      filters.status === "WIP" ||
      filters.status === "Not Started";
    if (needsCheck) {
      const wipActivityRows = await db.sequelize.query(
        `SELECT DISTINCT pud."projectId"
         FROM "projectUnitDetails" pud
         WHERE pud."projectId" IN (:projectIds)
           AND (pud."isDeleted" IS NULL OR pud."isDeleted" = '0')
           AND (
             COALESCE(pud."isGeotagged", 0) = 1
             OR LOWER(COALESCE(pud."nigraniCurrentStatus", '')) IN ('wip', 'completed')
             OR EXISTS (
               SELECT 1 FROM "attachments" a
               WHERE a."entityId" = pud."Id"
               AND a."attachmentType" IN ('PHOTO1', 'PHOTO2')
             )
           )`,
        { replacements: { projectIds: allProjectIdsList }, type: db.Sequelize.QueryTypes.SELECT }
      );
      wipActivityProjectIds = new Set(wipActivityRows.map((r) => r.projectId));
    }
  }

  const matchingProjectIds = [];
  const projectMap = {};
  for (const p of projects) {
    const { matchesFilter } = getStatusAndScale(p, filters.status, { wipActivityProjectIds });
    if (!matchesFilter) continue;

    // Filter 1 & 3: excludeIay / excludeCybergram
    const msdpItemsName = p.msdpItemsName || "";
    const refSubItemsName = p.refSubItemsName || "";
    if (msdpItemsName.toUpperCase() === "IAY" || refSubItemsName.toUpperCase() === "IAY") continue;
    if (refSubItemsName.toUpperCase() === "CYBERGRAM") continue;

    // Filter 2: excludePqProjectTypes
    const pqName = p.pqProjectTypeName || "";
    const excludedLabels = ['Drinking Water', 'HandPump', 'Sanitation Projects'];
    if (excludedLabels.includes(pqName)) continue;

    matchingProjectIds.push(p.Id);
    projectMap[p.Id] = p;
  }

  if (matchingProjectIds.length === 0) {
    return {
      unitsList: [],
      pagination: emptyUnitsPagination(page, size),
      cgoUnitsList: [],
      cgoUnitsPagination: emptyUnitsPagination(page, size),
    };
  }

  const baseUnitWhereAnd = [
    { isDeleted: 0 },
    { projectId: { [db.Sequelize.Op.in]: matchingProjectIds } },
    // Dropped units must not appear as map pins (they look like "Not Started")
    db.sequelize.literal(`COALESCE("projectUnitDetails"."droppedUnit", 0) = 0`),
  ];
  if (hasFilterValue(filters.organization)) {
    baseUnitWhereAnd.push({ organization: String(filters.organization).trim() });
  }
  const unitStatusWhere = buildUnitStatusWhere(filters.status);
  if (unitStatusWhere) baseUnitWhereAnd.push(unitStatusWhere);

  const stateWhere = [
    ...baseUnitWhereAnd,
    db.sequelize.literal(NIGRANI_STATE_ORG_SQL),
  ];
  const cgoWhere = [
    ...baseUnitWhereAnd,
    db.sequelize.literal(NIGRANI_CGO_ORG_SQL),
  ];

  const [stateResult, cgoResult] = await Promise.all([
    fetchPmjvkUnitsPage({
      unitWhereConditions: stateWhere,
      projectMap,
      page,
      size,
      offset,
    }),
    fetchPmjvkUnitsPage({
      unitWhereConditions: cgoWhere,
      projectMap,
      page,
      size,
      offset,
    }),
  ]);

  return {
    unitsList: stateResult.unitsList,
    pagination: stateResult.pagination,
    cgoUnitsList: cgoResult.unitsList,
    cgoUnitsPagination: cgoResult.pagination,
  };
};

const UNIT_FIELD_OFFICER_ASSIGNED_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "userProjects" AS up
    INNER JOIN "users" AS u ON u."Id" = up."userId"
    INNER JOIN "roles" AS r ON r."Id" = u."roleId"
    WHERE up."projectId" = "projectUnitDetails"."Id"
      AND r."name" = 'Field Officer'
      AND up."isActive" = true
  )
`;

const UNIT_FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL = `
  NOT EXISTS (
    SELECT 1
    FROM "userProjects" AS up
    INNER JOIN "users" AS u ON u."Id" = up."userId"
    INNER JOIN "roles" AS r ON r."Id" = u."roleId"
    WHERE up."projectId" = "projectUnitDetails"."Id"
      AND r."name" = 'Field Officer'
      AND up."isActive" = true
  )
`;

const NIGRANI_STATE_ORG_SQL = `(
  "projectUnitDetails"."organization" IS NULL
  OR TRIM("projectUnitDetails"."organization") = ''
  OR LOWER(TRIM("projectUnitDetails"."organization")) = 'state'
)`;

const NIGRANI_CGO_ORG_SQL = `(
  "projectUnitDetails"."organization" IS NOT NULL
  AND TRIM("projectUnitDetails"."organization") <> ''
  AND LOWER(TRIM("projectUnitDetails"."organization")) <> 'state'
)`;

const emptyUnitsPagination = (page, size) => ({
  total: 0,
  page,
  size,
  totalPages: 0,
});

const mapNigraniUnitGeoRow = (row, projectRow = {}) => {
  const status = resolveNigraniUnitMapStatus(row);
  return {
    Id: row.Id,
    unitId: row.unitCode || row.unitId || null,
    titleOrProjectName: row.titleOrProjectName,
    lat: row.lat != null ? Number(row.lat) : null,
    lng: row.lng != null ? Number(row.lng) : null,
    pincode: row.pincode != null ? Number(row.pincode) : null,
    block: row.block ? { name: row.block.name } : null,
    district: row.district ? { name: row.district.name } : null,
    state: row.state ? { name: row.state.name } : null,
    unitBlockName: row.block?.name ?? null,
    unitDistrictName: row.district?.name ?? null,
    unitStateName: row.state?.name ?? null,
    isGeoTagged: Number(row.isGeotagged) === 1,
    departmentName:
      row.departmentName ||
      row.organization ||
      row.nameOfTheExecutingDepartment ||
      null,
    address: row.address || row.completeAddress || null,
    projectDurationMonths:
      row.projectDurationMonths != null
        ? Number(row.projectDurationMonths)
        : null,
    noOfUnitsCompleted: Number(row.noOfUnitsCompleted || 0),
    noOfUnitsCompletedNotFunctional: Number(
      row.noOfUnitsCompletedNotFunctional || 0
    ),
    noOfUnitsFunctional: Number(row.noOfUnitsFunctional || 0),
    noOfUnitsWorkInProgress: Number(row.noOfUnitsWorkInProgress || 0),
    noOfUnitsNotStarted: Number(row.noOfUnitsNotStarted || 0),
    droppedUnit: Number(row.droppedUnit || 0),
    organization: row.organization || null,
    unitCost: row.unitCost != null ? Number(row.unitCost) : null,
    nigraniCurrentStatus: row.nigraniCurrentStatus ?? null,
    status,
    attachments: (row.attachments || []).map(mapAttachmentInstance),
    project: {
      projectId: projectRow.legacyId || projectRow.Id,
      projectName:
        projectRow.projectName ||
        row.project?.projectName ||
        row.titleOrProjectName ||
        null,
      organization: projectRow.organization || row.organization || null,
      projectBlockName: projectRow.blockTownName || row.block?.name || null,
      projectDistrictName: projectRow.districtName || row.district?.name || null,
      projectStateName: projectRow.stateName || row.state?.name || null,
      totalProjectCost: Number(projectRow.totalProjectCost || 0),
      centralShareBill: Number(projectRow.centralShareBill || 0),
      stateShareBill: Number(projectRow.stateShareBill || 0),
      totalBilledAmount: Number(projectRow.totalBilledAmount || 0),
      sector: row.project?.sector?.name
        ? { name: row.project.sector.name }
        : null,
      projectType: row.project?.projectType?.name
        ? { name: row.project.projectType.name }
        : null,
      cgo: row.project?.cgo?.name ? { name: row.project.cgo.name } : null,
      yearApproval: row.project?.approvalFinancialYear?.value
        ? { value: row.project.approvalFinancialYear.value }
        : null,
      status,
    },
  };
};

const fetchPmjvkUnitsPage = async ({
  unitWhereConditions,
  projectMap,
  page,
  size,
  offset,
}) => {
  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    where: {
      [db.Sequelize.Op.and]: unitWhereConditions,
    },
    include: [
      { model: db.blocks, as: "block", required: false },
      { model: db.districts, as: "district", required: false },
      { model: db.states, as: "state", required: false },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: {
          entityType: {
            [db.Sequelize.Op.in]: ["PROJECT_UNIT_IMAGE"],
          },
        },
      },
    ],
    order: [["createdAt", "DESC"]],
    limit: size,
    offset,
    distinct: true,
  });

  return {
    unitsList: rows.map((row) =>
      mapPmjvkUnitGeoRow(row, projectMap[row.projectId] || {})
    ),
    pagination: {
      total: count,
      page,
      size,
      totalPages: count > 0 ? Math.ceil(count / size) : 0,
    },
  };
};

const fetchNigraniUnitsPage = async ({
  unitWhereConditions,
  projectMap,
  page,
  size,
  offset,
}) => {
  const query = {
    where: {
      [db.Sequelize.Op.and]: unitWhereConditions,
    },
    include: [
      { model: db.blocks, as: "block", required: false },
      { model: db.districts, as: "district", required: false },
      { model: db.states, as: "state", required: false },
      {
        model: db.projects,
        as: "project",
        required: false,
        attributes: ["Id", "projectName"],
        include: [
          { model: db.sectors, as: "sector", attributes: ["name"], required: false },
          {
            model: db.projectTypes,
            as: "projectType",
            attributes: ["name"],
            required: false,
          },
          { model: db.cgos, as: "cgo", attributes: ["name"], required: false },
          {
            model: db.financialYears,
            as: "approvalFinancialYear",
            attributes: ["value"],
            required: false,
          },
        ],
      },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: {
          entityType: {
            [db.Sequelize.Op.in]: ["PROJECT_UNIT", "PROJECT_UNIT_IMAGE"],
          },
        },
      },
    ],
    order: [["createdAt", "DESC"]],
    distinct: true,
  };
  if (size != null) {
    query.limit = size;
    query.offset = offset;
  }
  const { count, rows } = await db.projectUnitDetails.findAndCountAll(query);

  return {
    unitsList: rows.map((row) =>
      mapNigraniUnitGeoRow(row, projectMap[row.projectId] || {})
    ),
    pagination: {
      total: count,
      page,
      size: size ?? count,
      totalPages:
        size != null ? (count > 0 ? Math.ceil(count / size) : 0) : count > 0 ? 1 : 0,
    },
  };
};

const getNigraniLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const isExport = String(filters.export).toLowerCase() === "true";
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = isExport
    ? null
    : Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = isExport ? null : (page - 1) * size;

  // Fetch all base stats matching standard filters for Nigrani
  const projects = await getNigraniBaseStatsData(filters);

  // Apply project-level status filter
  const matchingProjectIds = [];
  const projectMap = {};
  for (const p of projects) {
    let matchesFilter = true;
    if (filters.status && filters.status !== "All") {
      const completedNigrani = parseFloat(p.completedNigraniUnits || 0);
      const wipNigrani = parseFloat(p.wipNigraniUnits || 0);
      const notStartedNigrani = parseFloat(p.notStartedNigraniUnits || 0);
      const newNigrani = parseFloat(p.newNigraniUnits || 0);
      if (filters.status === "Completed") {
        matchesFilter = completedNigrani > 0;
      } else if (filters.status === "WIP") {
        matchesFilter = wipNigrani > 0;
      } else if (filters.status === "Not Started") {
        matchesFilter = notStartedNigrani > 0;
      } else if (filters.status === "New") {
        matchesFilter = newNigrani > 0;
      } else if (filters.status === "Overdue") {
        matchesFilter = false;
      } else {
        matchesFilter = false;
      }
    }

    if (!matchesFilter) continue;

    matchingProjectIds.push(p.Id);
    projectMap[p.Id] = p;
  }

  if (matchingProjectIds.length === 0) {
    return {
      unitsList: [],
      pagination: emptyUnitsPagination(page, size),
      cgoUnitsList: [],
      cgoUnitsPagination: emptyUnitsPagination(page, size),
    };
  }

  const baseUnitWhereConditions = [
    { isDeleted: 0 },
    { droppedUnit: 0 },
    nigraniSourcedUnitWhere(),
    { projectId: { [db.Sequelize.Op.in]: matchingProjectIds } },
  ];

  if (hasFilterValue(filters.districtId)) {
    baseUnitWhereConditions.push({
      districtId: String(filters.districtId).trim(),
    });
  }
  if (hasFilterValue(filters.blockId)) {
    baseUnitWhereConditions.push({
      blockId: String(filters.blockId).trim(),
    });
  }

  if (filters.isGeotagged === "true") {
    baseUnitWhereConditions.push(nigraniGeotaggedUnitWhere());
  } else if (filters.isGeotagged === "false") {
    baseUnitWhereConditions.push({ isNigrani: 1, isGeotagged: 0 });
  }

  if (filters.isFieldOfficerAssigned === "true") {
    baseUnitWhereConditions.push(
      db.sequelize.literal(UNIT_FIELD_OFFICER_ASSIGNED_EXISTS_SQL)
    );
  } else if (filters.isFieldOfficerAssigned === "false") {
    baseUnitWhereConditions.push(
      db.sequelize.literal(UNIT_FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL)
    );
  }

  if (hasFilterValue(filters.organization)) {
    baseUnitWhereConditions.push({
      organization: String(filters.organization).trim(),
    });
  }

  const unitStatusWhere = buildNigraniUnitStatusWhere(filters.status);
  if (unitStatusWhere) baseUnitWhereConditions.push(unitStatusWhere);

  const stateWhere = [
    ...baseUnitWhereConditions,
    db.sequelize.literal(NIGRANI_STATE_ORG_SQL),
  ];
  const cgoWhere = [
    ...baseUnitWhereConditions,
    db.sequelize.literal(NIGRANI_CGO_ORG_SQL),
  ];

  const [stateResult, cgoResult] = await Promise.all([
    fetchNigraniUnitsPage({
      unitWhereConditions: stateWhere,
      projectMap,
      page,
      size,
      offset,
    }),
    fetchNigraniUnitsPage({
      unitWhereConditions: cgoWhere,
      projectMap,
      page,
      size,
      offset,
    }),
  ]);

  return {
    unitsList: stateResult.unitsList,
    pagination: stateResult.pagination,
    cgoUnitsList: cgoResult.unitsList,
    cgoUnitsPagination: cgoResult.pagination,
  };
};

const getPmjvkStatewiseAspirationalBlockCounts = async () => {
  const states = await db.states.findAll({
    attributes: [
      ["name", "stateName"],
      ["Id", "stateId"],
      [
        db.Sequelize.fn("COUNT", db.Sequelize.col("districts->blocks.Id")),
        "aspirationalBlockCount"
      ]
    ],
    include: [
      {
        model: db.districts,
        as: "districts",
        attributes: [],
        required: false,
        include: [
          {
            model: db.blocks,
            as: "blocks",
            attributes: [],
            required: false,
            where: { isAspirationalBlock: true }
          }
        ]
      }
    ],
    group: ["states.Id", "states.name"],
    order: [["name", "ASC"]],
    raw: true
  });

  return states.map(row => ({
    stateName: row.stateName,
    stateId: row.stateId,
    aspirationalBlockCount: parseInt(row.aspirationalBlockCount || 0, 10)
  }));
};

module.exports = {
  getPmjvkLegacyDashboardSectorWise,
  getNigraniLegacyDashboardSectorWise,
  getPmjvkLegacyDashboardProjectUnitsPaginated,
  getNigraniLegacyDashboardProjectUnitsPaginated,
  getPmjvkLegacyStatewiseStatusCounts,
  getNigraniLegacyStatewiseStatusCounts,
  getPmjvkLegacyDistrictwiseStatusCounts,
  getNigraniLegacyDistrictwiseStatusCounts,
  getPmjvkLegacyYearwiseStatusCounts,
  getNigraniLegacyYearwiseStatusCounts,
  getPmjvkLegacyStatewiseGeotaggedBreakdown,
  getPmjvkLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStatewiseGeotaggedBreakdown,
  getNigraniLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown,
  getPmjvkLegacyYearwiseUcStatus,
  getNigraniLegacyYearwiseUcStatus,
  getPmjvkStatewiseAspirationalBlockCounts
};

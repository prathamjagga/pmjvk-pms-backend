"use strict";

const { filter } = require("pdfkit");
const db = require("../../models");
const { getProjectUnitCounterStatus } = require("../../utils/projectUnitStatus");
const { getPmjvkBaseStatsData, getNigraniBaseStatsData, getStatusAndScale } = require("./baseStats");
const { EXCLUDED_CGO_ALLOCATION_IDS, STATE_EXECUTED_PROJECT_SQL, hasFilterValue, buildPmjvkFocusAreaCondition, buildPmjvkFocusAreaStateIdsSql, normalizeFocusPrograms, nigraniGeotaggedUnitWhere, nigraniNonGeotaggedUnitWhere, nigraniSourcedUnitWhere, nigraniBhuvanPhotoSql, nigraniEffectiveStatusSql, resolveNigraniEffectiveStatus, isNigraniStateOrganization, splitNigraniProjectsByOrganization, shouldExcludeNigraniCgo, buildNigraniProjectUnitTotals, getNigraniFinancialScale, shouldExcludeToBeDroppedUnits, buildNotToBeDroppedUnitSql, getCpoAssignedProjectIds} = require("./filterUtils");
const { D, toNumber, add, div, rupeesToLakhs, accum, percent, pendingAmount, toFixedNumber, toTruncatedNumber } = require("../../utils/decimalMath");
const { getPmjvkUcBucketSums, buildPmjvkUcProjectScope } = require("./ucBucketSums");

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

/** Approved units for one project, same formula as /pmjvk-dashboard totalProjects. */
const unitsApprovedForProject = (p) => {
  const effUnits = Math.max(
    (Number(p.nUnits) || 0) - (Number(p.projectDroppedUnitsNumber) || 0),
    0
  );
  const trackedUnits =
    (Number(p.unitsCompleted) || 0) +
    (Number(p.wipUnits) || 0) +
    (Number(p.notStartedUnits) || 0) +
    (Number(p.tbdUnits) || 0);
  return effUnits > 0 ? Math.min(trackedUnits, effUnits) : trackedUnits;
};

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

const resolvePmjvkSector = (sectorId, sectorName, sectorIdMap, sectorNameIdMap) => {
  const rawKey = (sectorName || "").toUpperCase().trim();
  let resolvedId = sectorId || null;
  let resolvedName = sectorName || "Unknown";

  if (rawKey) {
    if (sectorNameIdMap[rawKey]) {
      resolvedId = sectorNameIdMap[rawKey];
    } else if (rawKey === "ANIMAL HUSBANDRY") {
      resolvedId = sectorNameIdMap["ANIMAL HUSBANDARY"];
    } else if (rawKey === "OTHERS") {
      resolvedId = sectorNameIdMap["OTHERS/MISC"] || sectorNameIdMap["MISC"];
    } else if (rawKey === "OTHER CI") {
      resolvedId = sectorNameIdMap["OTHER COMMUNITY INFRASTRUCTURE"];
    }

    if (resolvedId && sectorIdMap[resolvedId]) {
      resolvedName = sectorIdMap[resolvedId].name;
    } else {
      resolvedId = null;
      resolvedName = "Unknown";
    }
  }

  return { sectorId: resolvedId, sectorName: resolvedName };
};

/**
 * Per-sector UC approved. Same certificate sum as /pmjvk-dashboard
 * totalUcApproved, grouped by project sector. Filters and the state-scoped
 * CGO skip apply. Raw sum, no /100 and no rounding.
 */
const getPmjvkUcApprovedBySector = async (filters = {}, { excludeCgoProjects = false } = {}) => {
  const scope = await buildPmjvkUcProjectScope(filters, { excludeCgoProjects });
  const rows = await db.sequelize.query(
    `SELECT p."sectorId" AS "sectorId", s.name AS "sectorName",
       COALESCE(SUM(COALESCE(cert.total_uc_received, 0)), 0) AS amt
     FROM public.msdp_uc_certificate cert
     JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
     JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     LEFT JOIN public.sectors s ON s."Id" = p."sectorId"
     ${scope.financialJoin}
     WHERE COALESCE(cert.is_deleted, 0) = 0
       AND COALESCE(p."isDeleted", 0) = 0
       ${scope.whereSql}
     GROUP BY p."sectorId", s.name`,
    { replacements: scope.replacements, type: db.Sequelize.QueryTypes.SELECT }
  );
  return rows;
};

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

  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);
  const aggregatedMap = new Map();

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    const { sectorId, sectorName } = resolvePmjvkSector(p.sectorId, p.sectorName, sectorIdMap, sectorNameIdMap);
    const key = sectorId || "UNKNOWN";
    if (!aggregatedMap.has(key)) {
      aggregatedMap.set(key, {
        sectorId,
        sectorName,
        totalProjects: 0,
        completedProjects: 0,
        functionalProjects: 0,
        totalCentralSupport: D(0),
        totalUcApproved: D(0),
      });
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const droppedUnits = parseFloat(p.droppedUnitsNumber || 0);
    const acc = aggregatedMap.get(key);
    acc.totalProjects += nUnits - droppedUnits;
    if (p.yearApproval) {
      acc.completedProjects += parseFloat(p.unitsCompleted || 0);
      acc.functionalProjects += parseFloat(p.functionalUnits || 0);
    }
    acc.totalCentralSupport = add(acc.totalCentralSupport, p.centralSupport || 0);
  }

  const ucRows = await getPmjvkUcApprovedBySector(filters, { excludeCgoProjects });
  for (const row of ucRows) {
    const { sectorId, sectorName } = resolvePmjvkSector(row.sectorId, row.sectorName, sectorIdMap, sectorNameIdMap);
    const key = sectorId || "UNKNOWN";
    if (!aggregatedMap.has(key)) {
      aggregatedMap.set(key, {
        sectorId,
        sectorName,
        totalProjects: 0,
        completedProjects: 0,
        functionalProjects: 0,
        totalCentralSupport: D(0),
        totalUcApproved: D(0),
      });
    }
    const acc = aggregatedMap.get(key);
    acc.totalUcApproved = add(acc.totalUcApproved, row.amt || 0);
  }

  const sectorWiseProgress = Array.from(aggregatedMap.values())
    .filter((acc) => acc.sectorId !== null)
    .map((acc) => ({
      sectorId: acc.sectorId,
      sectorName: acc.sectorName,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      functionalProjects: acc.functionalProjects,
      totalUcApproved: toNumber(acc.totalUcApproved),
      totalCentralSupport: toNumber(acc.totalCentralSupport),
    }))
    .sort((a, b) => a.sectorName.localeCompare(b.sectorName));

  return { sectorWiseProgress };
};

const getNigraniLegacyDashboardSectorWise = async (filters = {}) => {
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects, filters);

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
  functionalProjects: 0,
  wipProjects: 0,
  notStartedProjects: 0,
  overdueProjects: 0,
  totalProjectCost: 0,
  totalCentralSupport: 0,
});

/**
 * Per-state central share released for state-executed projects.
 * Same two-part sum as /pmjvk-dashboard totalCentralShareReleased when a
 * stateId is set:
 *   A) unit centralRel1/2/3 on approved projects whose unit organization is state
 *   B) cgoCentralRelease from FY 2023-24, msdp allocation rows, excluding known
 *      bad ids, and only that state's own rows (cgoId is null).
 * Only stateId narrows it. A project is CGO when its unit organization is set
 * and is not "state".
 */
const getCentralShareReleasedByState = async (filters = {}) => {
  const replacements = {
    approvedRefStatusId: "2e48cf2e570a4ba",
    fyFrom: "2023-24",
    excludedAllocationIds: EXCLUDED_CGO_ALLOCATION_IDS,
  };
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const unitStateFilter = hasState ? `AND p."stateId" = :stateId` : "";
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  const projectFocusCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  const unitFocusCondition = buildPmjvkFocusAreaCondition("pud", filters.focusPrograms, false);
  const focusUnitFilter = projectFocusCondition
    ? `AND ${projectFocusCondition}\n          AND ${unitFocusCondition}`
    : "";
  const focusCgoStateFilter = focusStateIdsSql
    ? `AND c."stateId" IN (${focusStateIdsSql})`
    : "";
  const cgoStateFilter = `${hasState ? `AND c."stateId" = :stateId` : ""}\n          ${focusCgoStateFilter}`;

  const [unitRows, cgoRows] = await Promise.all([
    db.sequelize.query(
      `SELECT p."stateId" AS "stateId",
         COALESCE(SUM(
           COALESCE(pud."centralRel1", 0) + COALESCE(pud."centralRel2", 0) + COALESCE(pud."centralRel3", 0)
         ), 0) AS amt
       FROM "projectUnitDetails" pud
       JOIN "projects" p ON p."legacyId" = pud."pmjvkUcLegacyId"
       WHERE COALESCE(pud."isDeleted", 0) = 0
         AND COALESCE(p."isDeleted", 0) = 0
         AND p."refStatusId" = :approvedRefStatusId
         AND pud."pmjvkUcLegacyId" IS NOT NULL
         AND ${STATE_EXECUTED_PROJECT_SQL}
         ${unitStateFilter}
         ${focusUnitFilter}
       GROUP BY p."stateId"`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
    db.sequelize.query(
      `SELECT c."stateId" AS "stateId",
         COALESCE(SUM(c.amount), 0) AS amt
       FROM "cgoCentralRelease" c
       JOIN "financialYears" fy ON fy."Id" = c."financialYear"
       WHERE fy.value >= :fyFrom
         AND c.amount IS NOT NULL
         AND c.msdp_fund_allocation_id IS NOT NULL
         AND c.msdp_fund_allocation_id NOT IN (:excludedAllocationIds)
         AND c."cgoId" IS NULL
         ${cgoStateFilter}
       GROUP BY c."stateId"`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
  ]);

  const byState = new Map();
  let total = D(0);
  for (const row of [...unitRows, ...cgoRows]) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.stateId == null || String(row.stateId).trim() === "") continue;
    const key = String(row.stateId);
    byState.set(key, add(byState.get(key) || 0, amount));
  }

  return { byState, total: toNumber(total) };
};

/**
 * Per-state central billed amount. Same two-part sum as /pmjvk-dashboard
 * centralBilledAmount: approved pmjvk_bills (status 3) plus SPARSH pfmsData
 * (status 3, not previously approved). Raw sum, no /100 and no rounding.
 * Only stateId narrows it, via pmjvk_bills.state_code and pfmsData.stateId.
 */
const getCentralBilledAmountByState = async (filters = {}) => {
  const replacements = {};
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const billStateFilter = hasState ? `AND b."state_code" = :stateId` : "";
  const sparshStateFilter = hasState ? `AND s."stateId" = :stateId` : "";
  const focusProjectCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  const unlinkedProjectFilter = focusProjectCondition
    ? ""
    : `OR s."projectId" IS NULL`;

  const rows = await db.sequelize.query(
    `WITH active AS (
       SELECT p."Id" AS project_id
       FROM public.projects p
       JOIN public."refStatuses" rs
         ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
       WHERE COALESCE(p."isDeleted", 0) = 0
         ${focusProjectCondition ? `AND ${focusProjectCondition}` : ""}
     )
     SELECT state_id AS "stateId", COALESCE(SUM(amt), 0) AS amt
     FROM (
       SELECT b."state_code" AS state_id, COALESCE(b.bill_central_share, 0) AS amt
       FROM public.pmjvk_bills b
       JOIN active a ON a.project_id = b.project_id
       WHERE b.status::text = '3'
         ${billStateFilter}
       UNION ALL
       SELECT s."stateId" AS state_id, COALESCE(s.center_share_bill, 0) AS amt
       FROM public."pfmsData" s
       WHERE s.status::text = '3'
         AND COALESCE(s.old_approved_status::text, '') <> '3'
         AND (
           EXISTS (SELECT 1 FROM active a WHERE a.project_id = s."projectId")
           ${unlinkedProjectFilter}
         )
         ${sparshStateFilter}
     ) billed
     GROUP BY state_id`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byState = new Map();
  let total = D(0);
  for (const row of rows) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.stateId == null || String(row.stateId).trim() === "") continue;
    const key = String(row.stateId);
    byState.set(key, add(byState.get(key) || 0, amount));
  }

  return { byState, total: toNumber(total) };
};

/**
 * Per-district central billed amount. Same two-part sum as the statewise
 * centralBilledAmount, grouped by district. pmjvk_bills.disct_code stores
 * districts.Id. pfmsData.dist_code stores districts.distCode, joined within
 * the PFMS row's state so the same code in another state is not reused.
 * Only stateId narrows it.
 */
const getCentralBilledAmountByDistrict = async (stateId) => {
  const replacements = {};
  const hasState = hasFilterValue(stateId);
  if (hasState) replacements.stateId = String(stateId).trim();
  const billStateFilter = hasState ? `AND b."state_code" = :stateId` : "";
  const sparshStateFilter = hasState ? `AND s."stateId" = :stateId` : "";

  const rows = await db.sequelize.query(
    `WITH active AS (
       SELECT p."Id" AS project_id
       FROM public.projects p
       JOIN public."refStatuses" rs
         ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
       WHERE COALESCE(p."isDeleted", 0) = 0
     )
     SELECT district_id AS "districtId", COALESCE(SUM(amt), 0) AS amt
     FROM (
       SELECT b."disct_code" AS district_id, COALESCE(b.bill_central_share, 0) AS amt
       FROM public.pmjvk_bills b
       JOIN active a ON a.project_id = b.project_id
       WHERE b.status::text = '3'
         ${billStateFilter}
       UNION ALL
       SELECT d."Id" AS district_id, COALESCE(s.center_share_bill, 0) AS amt
       FROM public."pfmsData" s
       JOIN public.districts d
         ON d."stateId" = s."stateId"
        AND NULLIF(TRIM(d."distCode"::text), '') IS NOT NULL
        AND TRIM(d."distCode"::text) = TRIM(s.dist_code::text)
       WHERE s.status::text = '3'
         AND COALESCE(s.old_approved_status::text, '') <> '3'
         AND (
           EXISTS (SELECT 1 FROM active a WHERE a.project_id = s."projectId")
           OR s."projectId" IS NULL
         )
         ${sparshStateFilter}
     ) billed
     GROUP BY district_id`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byDistrict = new Map();
  let total = D(0);
  for (const row of rows) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.districtId == null || String(row.districtId).trim() === "") continue;
    const key = String(row.districtId);
    byDistrict.set(key, add(byDistrict.get(key) || 0, amount));
  }

  return { byDistrict, total: toNumber(total) };
};

/**
 * Per-state remitted back to CFI. Same sum as /pmjvk-dashboard
 * remittedBackToCfi: cfiReturns.amount where legacyId is set. Raw sum,
 * no /100 and no rounding. Only stateId narrows it.
 */
const getRemittedBackToCfiByState = async (filters = {}) => {
  const replacements = {};
  const hasState = hasFilterValue(filters.stateId);
  if (hasState) replacements.stateId = String(filters.stateId).trim();
  const focusStateIdsSql = buildPmjvkFocusAreaStateIdsSql(filters.focusPrograms);
  const stateFilters = [];
  if (hasState) stateFilters.push(`"stateId" = :stateId`);
  if (focusStateIdsSql) stateFilters.push(`"stateId" IN (${focusStateIdsSql})`);
  const stateFilter = stateFilters.length
    ? `AND ${stateFilters.join(" AND ")}`
    : "";

  const rows = await db.sequelize.query(
    `SELECT "stateId", COALESCE(SUM(amount), 0) AS amt
     FROM public."cfiReturns"
     WHERE "legacyId" IS NOT NULL
       ${stateFilter}
     GROUP BY "stateId"`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byState = new Map();
  let total = D(0);
  for (const row of rows) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.stateId == null || String(row.stateId).trim() === "") continue;
    const key = String(row.stateId);
    byState.set(key, add(byState.get(key) || 0, amount));
  }

  return { byState, total: toNumber(total) };
};

/**
 * Per-state UC approved. Same certificate sum as /pmjvk-dashboard
 * totalUcApproved. stateId / minUnitCost / excludeCgoProjects (cgoId null)
 * narrow the project set; org-based CGO skip stays on (state-executed only).
 * Raw sum, no /100 and no rounding.
 */
const getPmjvkUcApprovedByState = async (filters = {}) => {
  const scopeFilters = {
    stateId: hasFilterValue(filters.stateId) ? String(filters.stateId).trim() : undefined,
    minUnitCost: filters.minUnitCost,
    excludeCgoProjects: filters.excludeCgoProjects,
    excludeUtProjects: filters.excludeUtProjects,
    excludeToBeDroppedUnits: filters.excludeToBeDroppedUnits,
    focusPrograms: filters.focusPrograms,
  };
  const scope = await buildPmjvkUcProjectScope(scopeFilters, {
    excludeCgoProjects: true,
  });
  const rows = await db.sequelize.query(
    `SELECT p."stateId" AS "stateId",
       COALESCE(SUM(COALESCE(cert.total_uc_received, 0)), 0) AS amt
     FROM public.msdp_uc_certificate cert
     JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
     JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     ${scope.financialJoin}
     WHERE COALESCE(cert.is_deleted, 0) = 0
       AND COALESCE(p."isDeleted", 0) = 0
       ${scope.whereSql}
     GROUP BY p."stateId"`,
    { replacements: scope.replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byState = new Map();
  let total = D(0);
  for (const row of rows) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.stateId == null || String(row.stateId).trim() === "") continue;
    const key = String(row.stateId);
    byState.set(key, add(byState.get(key) || 0, amount));
  }

  return { byState, total: toNumber(total) };
};

/**
 * Per-district UC approved. Same certificate sum as the statewise
 * totalUcApproved, grouped by project district. Only stateId narrows it.
 * CGO projects are excluded. Raw sum, no /100 and no rounding.
 */
const getPmjvkUcApprovedByDistrict = async (stateId) => {
  const scope = await buildPmjvkUcProjectScope(
    hasFilterValue(stateId) ? { stateId: String(stateId).trim() } : {},
    { excludeCgoProjects: true }
  );
  const rows = await db.sequelize.query(
    `SELECT p."districtId" AS "districtId",
       COALESCE(SUM(COALESCE(cert.total_uc_received, 0)), 0) AS amt
     FROM public.msdp_uc_certificate cert
     JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
     JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     ${scope.financialJoin}
     WHERE COALESCE(cert.is_deleted, 0) = 0
       AND COALESCE(p."isDeleted", 0) = 0
       ${scope.whereSql}
     GROUP BY p."districtId"`,
    { replacements: scope.replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byDistrict = new Map();
  let total = D(0);
  for (const row of rows) {
    const amount = D(row.amt || 0);
    total = add(total, amount);
    if (row.districtId == null || String(row.districtId).trim() === "") continue;
    const key = String(row.districtId);
    byDistrict.set(key, add(byDistrict.get(key) || 0, amount));
  }

  return { byDistrict, total: toNumber(total) };
};

const isStateExecutedOrganization = (organization) =>
  !organization || ["state", "State", "STATE"].includes(String(organization).trim());

/**
 * State-executed project cost and central support.
 * groupField is "stateId" or "districtId". Callers pass the project set to sum;
 * statewise keeps minUnitCost / excludeCgoProjects on that set (with stateId).
 */
const accumulateStateExecutedFinancials = (projects, groupField) => {
  const byGroup = new Map();
  let totalProjectCost = D(0);
  let totalCentralSupport = D(0);

  for (const p of projects) {
    if (!isStateExecutedOrganization(p.organization)) continue;
    if (!p[groupField]) continue;

    const cost = D(p.totalProjectCost || 0);
    const support = D(p.centralSupport || 0);
    totalProjectCost = add(totalProjectCost, cost);
    totalCentralSupport = add(totalCentralSupport, support);

    const key = String(p[groupField]);
    const prev = byGroup.get(key) || { totalProjectCost: D(0), totalCentralSupport: D(0) };
    prev.totalProjectCost = add(prev.totalProjectCost, cost);
    prev.totalCentralSupport = add(prev.totalCentralSupport, support);
    byGroup.set(key, prev);
  }

  return {
    byGroup,
    totalProjectCost: Number(totalProjectCost.toFixed(2)),
    totalCentralSupport: Number(totalCentralSupport.toFixed(2)),
  };
};

const getPmjvkLegacyStatewiseStatusCounts = async (filters = {}) => {
  const stateId = hasFilterValue(filters.stateId) ? String(filters.stateId).trim() : undefined;
  // Financials ignore most dashboard filters, but minUnitCost / excludeCgoProjects
  // must match /pmjvk-dashboard (all units ≥ threshold; cgoId IS NULL).
  const stateScopedFilters = {
    ...(stateId ? { stateId } : {}),
    minUnitCost: filters.minUnitCost,
    excludeCgoProjects: filters.excludeCgoProjects,
    excludeUtProjects: filters.excludeUtProjects,
    excludeToBeDroppedUnits: filters.excludeToBeDroppedUnits,
    focusPrograms: filters.focusPrograms,
  };
  const [projects, stateScopedProjects] = await Promise.all([
    getPmjvkBaseStatsData(filters),
    getPmjvkBaseStatsData(stateScopedFilters, { financialsOnly: true }),
  ]);
  const stateScopedFinancials = accumulateStateExecutedFinancials(stateScopedProjects, "stateId");

  const allStates = await db.states.findAll({
    attributes: ["Id", "name", "stateCode"],
    raw: true,
  });

  const stateById = buildEntityByIdMap(allStates);

  const stateMap = new Map();

  for (const p of projects) {
    if (!isStateExecutedOrganization(p.organization)) continue;

    const resolvedStateId = p.stateId || null;
    if (!resolvedStateId) continue;

    const resolvedEntity = resolveEntityById(resolvedStateId, stateById);
    const resolvedStateName = resolvedEntity?.name || "Unknown";

    const key = resolvedStateId;
    if (!stateMap.has(key)) {
      stateMap.set(key, createEmptyStateAcc(resolvedStateName, resolvedStateId));
    }

    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const acc = stateMap.get(key);
    acc.totalProjects += unitsApprovedForProject(p);
    if (p.yearApproval) {
      acc.completedProjects += parseFloat(p.unitsCompleted || 0);
      acc.functionalProjects += parseFloat(p.functionalUnits || 0);
      acc.wipProjects += wipUnits;
      acc.notStartedProjects += notStartedUnits;
    }
  }

  const [centralRelease, centralBilled, remittedBackToCfi, ucApproved] = await Promise.all([
    getCentralShareReleasedByState(stateScopedFilters),
    getCentralBilledAmountByState(stateScopedFilters),
    getRemittedBackToCfiByState(stateScopedFilters),
    getPmjvkUcApprovedByState(stateScopedFilters),
  ]);

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    const stateFinancials = stateScopedFinancials.byGroup.get(String(acc.stateId)) || {
      totalProjectCost: D(0),
      totalCentralSupport: D(0),
    };
    const totalUcApproved = ucApproved.byState.get(String(acc.stateId)) || D(0);
    const centralBilledAmount = centralBilled.byState.get(String(acc.stateId)) || D(0);
    const totalCentralSupport = stateFinancials.totalCentralSupport;
    const billedLakhs = rupeesToLakhs(centralBilledAmount);

    return {
      stateName: acc.stateName,
      stateId: acc.stateId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      functionalProjects: acc.functionalProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalCentralRelease: toNumber(centralRelease.byState.get(String(acc.stateId)) || 0),
      centralBilledAmount: toNumber(centralBilledAmount),
      remittedBackToCfi: toNumber(remittedBackToCfi.byState.get(String(acc.stateId)) || 0),
      totalUcApproved: toNumber(totalUcApproved),
      ucPercentage: toTruncatedNumber(percent(totalUcApproved, totalCentralSupport), 2),
      expenditurePercentage: toTruncatedNumber(
        percent(add(totalUcApproved, billedLakhs), totalCentralSupport),
        2
      ),
      totalProjectCost: Number(stateFinancials.totalProjectCost.toFixed(2)),
      totalCentralSupport: Number(totalCentralSupport.toFixed(2)),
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
      acc.functionalProjects += s.functionalProjects;
      acc.wipProjects += s.wipProjects;
      acc.notStartedProjects += s.notStartedProjects;
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, functionalProjects: 0, wipProjects: 0, notStartedProjects: 0, overdueProjects: 0,
      totalCentralRelease: 0, centralBilledAmount: 0, remittedBackToCfi: 0, totalUcApproved: 0,
      totalProjectCost: 0, totalCentralSupport: 0,
    }
  );
  // Financial keys follow stateId + minUnitCost + excludeCgoProjects (cgoId).
  // Other filters (sector/year/status/…) still do not change them.
  overall.totalProjectCost = stateScopedFinancials.totalProjectCost;
  overall.totalCentralSupport = stateScopedFinancials.totalCentralSupport;
  overall.totalCentralRelease = centralRelease.total;
  overall.centralBilledAmount = centralBilled.total;
  overall.remittedBackToCfi = remittedBackToCfi.total;
  overall.totalUcApproved = ucApproved.total;

  const ucBuckets = await getPmjvkUcBucketSums(filters, {
    excludeCgoProjects: hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization),
  });
  Object.assign(overall, ucBuckets);
  overall.totalUcApproved = ucApproved.total;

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
    splitNigraniProjectsByOrganization(projects, filters);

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
  const stateId = hasFilterValue(filters.stateId) ? String(filters.stateId).trim() : undefined;
  const stateOnlyFilters = {
    ...(stateId ? { stateId } : {}),
    excludeUtProjects: filters.excludeUtProjects,
    excludeToBeDroppedUnits: filters.excludeToBeDroppedUnits,
  };
  const [projects, stateScopedProjects, centralBilled, ucApproved] = await Promise.all([
    getPmjvkBaseStatsData(filters),
    getPmjvkBaseStatsData(stateOnlyFilters, { financialsOnly: true }),
    getCentralBilledAmountByDistrict(stateId),
    getPmjvkUcApprovedByDistrict(stateId),
  ]);
  const stateScopedFinancials = accumulateStateExecutedFinancials(stateScopedProjects, "districtId");

  const allDistricts = await db.districts.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });

  const districtById = buildEntityByIdMap(allDistricts);

  const districtMap = new Map();

  // Same project-set rule as /pmjvk-dashboard: when a state is selected and no
  // organization was requested, skip CGO projects (organization set and not state).
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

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
        functionalProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
      });
    }

    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const acc = districtMap.get(key);
    acc.totalProjects += unitsApprovedForProject(p);
    if (p.yearApproval) {
      acc.completedProjects += parseFloat(p.unitsCompleted || 0);
      acc.functionalProjects += parseFloat(p.functionalUnits || 0);
      acc.wipProjects += wipUnits;
      acc.notStartedProjects += notStartedUnits;
    }
  }

  const districtWise = Array.from(districtMap.values()).map((acc) => {
    const districtFinancials = stateScopedFinancials.byGroup.get(String(acc.districtId)) || {
      totalProjectCost: D(0),
      totalCentralSupport: D(0),
    };
    return {
      districtName: acc.districtName,
      districtId: acc.districtId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      functionalProjects: acc.functionalProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
      overdueProjects: 0,
      totalProjectCost: Number(districtFinancials.totalProjectCost.toFixed(2)),
      totalCentralSupport: Number(districtFinancials.totalCentralSupport.toFixed(2)),
      totalUcApproved: toNumber(ucApproved.byDistrict.get(String(acc.districtId)) || 0),
      centralBilledAmount: toNumber(centralBilled.byDistrict.get(String(acc.districtId)) || 0),
    };
  });

  districtWise.sort((a, b) => {
    if (a.districtName === "Unknown") return 1;
    if (b.districtName === "Unknown") return -1;
    return a.districtName.localeCompare(b.districtName);
  });

  return { districtWise };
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
    splitNigraniProjectsByOrganization(projects, filters);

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
    const { scale } = getStatusAndScale(p);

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
        completedProjects: 0,
        functionalProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
      });
    }

    const nUnits = parseFloat(p.nUnits || 0);
    const completedUnits = parseFloat(p.unitsCompleted || 0);
    const functionalUnits = parseFloat(p.functionalUnits || 0);
    const wipUnits = parseFloat(p.wipUnits || 0);
    const notStartedUnits = parseFloat(p.notStartedUnits || 0);

    const acc = yearMap.get(yearVal);
    accum(acc, "totalProjects", nUnits, scale);
    // completedUnits can be stale/inconsistent for a dropped project — never let it exceed
    // this project's own gross unit count (this function tracks totalProjects as gross
    // nUnits, not net of drops), or completedProjects can end up exceeding totalProjects.
    accum(acc, "completedProjects", Math.min(completedUnits, Math.max(0, nUnits)), scale);
    accum(acc, "functionalProjects", Math.min(functionalUnits, Math.max(0, nUnits)), scale);
    accum(acc, "wipProjects", wipUnits, scale);
    accum(acc, "notStartedProjects", notStartedUnits, scale);
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    return {
      year: acc.year,
      totalProjects: toNumber(acc.totalProjects),
      completedProjects: toNumber(acc.completedProjects),
      functionalProjects: toNumber(acc.functionalProjects),
      wipProjects: toNumber(acc.wipProjects),
      notStartedProjects: toNumber(acc.notStartedProjects),
      overdueProjects: 0,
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
      acc.completedProjects += y.completedProjects;
      acc.functionalProjects += y.functionalProjects;
      acc.wipProjects += y.wipProjects;
      acc.notStartedProjects += y.notStartedProjects;
      return acc;
    },
    {
      totalProjects: 0, completedProjects: 0, functionalProjects: 0, wipProjects: 0,
      notStartedProjects: 0, overdueProjects: 0,
    }
  );

  Object.assign(overall, await getPmjvkUcBucketSums(filters));

  return {
    overall,
    yearWise,
  };
};

/** Same remaining-unit rule as pmjvk-dashboard-summary unitsApproved. */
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
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.fn("COALESCE", db.Sequelize.col("droppedUnit"), 0)
        ),
        "droppedUnits",
      ],
    ],
    where: {
      projectId: { [db.Sequelize.Op.in]: ids },
      [db.Sequelize.Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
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

const sumRemainingUnitsForProjects = (projects = [], remainingById = new Map()) => {
  const seen = new Set();
  let total = 0;
  for (const p of projects) {
    if (!p?.Id || seen.has(p.Id)) continue;
    seen.add(p.Id);
    total += remainingById.get(p.Id) || 0;
  }
  return total;
};

const getNigraniLegacyYearwiseStatusCounts = async (filters = {}) => {
  const projects = await getNigraniBaseStatsData(filters, {
    groupByOrganization: true,
  });
  const projectUnitTotals = buildNigraniProjectUnitTotals(projects);
  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects, filters);
  const droppedByProjectId = await loadDroppedUnitsByProjectId(
    projects.map((p) => p.Id)
  );
  const remainingById = remainingUnitsByProjectId(projects, droppedByProjectId);

  const yearMap = new Map();
  const yearProjectIds = new Map();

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
      yearProjectIds.set(yearVal, new Set());
    }

    const completedNigUnits = parseInt(p.completedNigraniUnits || 0, 10);
    const wipNigUnits = parseInt(p.wipNigraniUnits || 0, 10);
    const notStartedNigUnits = parseInt(p.notStartedNigraniUnits || 0, 10);
    const newNigUnits = parseInt(p.newNigraniUnits || 0, 10);
    const geotagged = parseInt(p.geotaggedUnits || 0, 10);
    const nonGeotagged = parseInt(p.nonGeotaggedUnits || 0, 10);
    const dropped = parseInt(p.droppedUnits || 0, 10);

    const acc = yearMap.get(yearVal);
    const countedProjectIds = yearProjectIds.get(yearVal);
    if (p.Id && !countedProjectIds.has(p.Id)) {
      countedProjectIds.add(p.Id);
      acc.totalProjects += remainingById.get(p.Id) || 0;
    }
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

  stateOverall.totalProjects = sumRemainingUnitsForProjects(
    stateProjects,
    remainingById
  );
  const cgoWise = (cgoResult.cgoWise || []).map((row) => ({
    ...row,
    totalProjects: sumRemainingUnitsForProjects(
      cgoProjects.filter(
        (p) => (String(p.organization || "").trim() || "Unknown") === row.organization
      ),
      remainingById
    ),
  }));
  const cgoOverall = {
    ...cgoResult.cgoOverall,
    totalProjects: sumRemainingUnitsForProjects(cgoProjects, remainingById),
  };
  const overall = {
    ...reduceNigraniStatusOverall([stateOverall, cgoOverall]),
    totalProjects: sumRemainingUnitsForProjects(
      [...stateProjects, ...cgoProjects],
      remainingById
    ),
  };

  return {
    overall,
    stateOverall,
    cgoOverall,
    yearWise,
    cgoWise,
  };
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
    splitNigraniProjectsByOrganization(projects, filters);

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
    splitNigraniProjectsByOrganization(projects, filters);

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

    // Some units have a block but no district; take the district from the block, so they
    // sit under it (e.g. ARARIA → KURSAKANTA) instead of under an "Unknown" district
    const resolvedDistrict =
      resolveEntityById(p.districtId, districtById) ||
      resolveEntityById(blockById?.get(p.blockId)?.districtId, districtById);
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
      attributes: ["Id", "name", "districtId"],
      raw: true,
    }),
  ]);

  const { stateProjects, cgoProjects } =
    splitNigraniProjectsByOrganization(projects, filters);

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

const getPmjvkLegacyYearwiseUcStatus = async (filters = {}, { excludeCgoProjects = false } = {}) => {
  const projects = await getPmjvkBaseStatsData(filters);

  const yearMap = new Map();

  for (const p of projects) {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    const { scale } = getStatusAndScale(p);

    const yearVal = p.approvalFyValue || "Unknown";

    if (!yearMap.has(yearVal)) {
      yearMap.set(yearVal, {
        year: yearVal,
        sanctioned: 0,
        dropped: 0,
        net: 0,
        completedUnits: 0,
        functional: 0,
        wip: 0,
        notStarted: 0,
        tbd: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalCentralUcReceivedCertOnly: 0,
        totalStateUcReceived: 0,
        financialCentralUcReceived: D(0),
        financialCentralUcPending: D(0),
        centralBillLakh: D(0),
        financialCentralUcPendingMinusBill: D(0),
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
    acc.completedUnits += parseFloat(p.unitsCompleted || 0);
    acc.functional += parseFloat(p.functionalUnits || 0);
    acc.wip += wipUnits;
    acc.notStarted += notStartedUnits;
    acc.tbd += tbdUnits;

    accum(acc, "totalProjectCost", p.totalProjectCost || 0, scale);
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
    const centralBillLakh = add(
      rupeesToLakhs(p.billsCentralShareRupees),
      rupeesToLakhs(p.pfmsCentralShareRupees)
    );
    accum(acc, "financialCentralUcReceived", p.totalCentralUcReceived || 0, scale);
    accum(acc, "centralBillLakh", centralBillLakh, scale);
    accum(
      acc,
      "financialCentralUcPending",
      pendingAmount(p.centralSupport || 0, p.totalCentralUcReceived || 0),
      scale
    );
    accum(
      acc,
      "financialCentralUcPendingMinusBill",
      pendingAmount(p.centralSupport || 0, add(p.totalCentralUcReceived || 0, centralBillLakh)),
      scale
    );
  }

  const yearWise = Array.from(yearMap.values()).map((acc) => {
    const net = acc.net;
    const completed = acc.completedUnits;

    const totalCentralSupport = acc.totalCentralSupport;
    const totalStateSupport = acc.totalStateSupport;
    const totalCentralUcReceived = acc.totalCentralUcReceived;
    const totalCentralUcReceivedCertOnly = acc.totalCentralUcReceivedCertOnly;
    const totalStateUcReceived = acc.totalStateUcReceived;

    const totalCentralUcPending = toFixedNumber(pendingAmount(totalCentralSupport, totalCentralUcReceived));
    const totalStateUcPending = toFixedNumber(pendingAmount(totalStateSupport, totalStateUcReceived));

    const overall_uc_percentage = toFixedNumber(percent(totalCentralUcReceived, totalCentralSupport));
    const pendingUcCr = toFixedNumber(div(totalCentralUcPending, 100));
    // Comp % = Completed / (Completed + WIP + Not Started) — as on the legacy portal, which leaves
    // TBD (to-be-dropped) units out of the denominator. The legacy portal truncates this to 2
    // decimals in the all-India view (98.408 -> 98.40) but rounds it in a state view
    // (99.989 -> 99.99), so do the same.
    const statusUnitTotal = add(completed, acc.wip, acc.notStarted);
    const compPctExact = percent(completed, statusUnitTotal);
    const statusTableCompletedPercentage = hasFilterValue(filters.stateId)
      ? toFixedNumber(compPctExact, 2)
      : toTruncatedNumber(compPctExact, 2);
    const statusTableUcPercentage = toNumber(
      percent(acc.financialCentralUcReceived, totalCentralSupport)
    );
    const statusTablePendingCr = toNumber(div(acc.financialCentralUcPending, 100));
    const statusTablePendingCrMinusBill = toNumber(div(acc.financialCentralUcPendingMinusBill, 100));
    const statusTableCentralBillAmount = toNumber(acc.centralBillLakh);
    const statusTableTotalUcApproved = toNumber(acc.financialCentralUcReceived);
    const statusTablePercentageIncludingBills = toNumber(
      percent(add(acc.financialCentralUcReceived, acc.centralBillLakh), totalCentralSupport)
    );

    return {
      year: acc.year || "Unknown",
      sanctioned: toNumber(acc.sanctioned),
      dropped: toNumber(acc.dropped),
      net: toNumber(net),
      completed: toNumber(completed),
      functional: toNumber(acc.functional),
      wip: toNumber(acc.wip),
      notStarted: toNumber(acc.notStarted),
      tbd: toNumber(acc.tbd),
      totalProjectCost: toNumber(acc.totalProjectCost),
      totalCentralSupport: toNumber(totalCentralSupport),
      totalCentralUcReceived: toNumber(totalCentralUcReceived),
      totalCentralUcReceivedCertOnly: toNumber(totalCentralUcReceivedCertOnly),
      totalStateUcReceived: toNumber(totalStateUcReceived),
      totalCentralUcPending,
      totalStateUcPending,
      overall_uc_percentage,
      pendingUcCr,
      statusTableCompletedPercentage,
      statusTableUcPercentage,
      statusTablePendingCr,
      statusTablePendingCrMinusBill,
      statusTableCentralBillAmount,
      statusTableTotalUcApproved,
      statusTablePercentageIncludingBills,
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
      acc.functional += row.functional;
      acc.wip += row.wip;
      acc.notStarted += row.notStarted;
      acc.tbd += row.tbd;
      acc.totalProjectCost = Number((acc.totalProjectCost + row.totalProjectCost).toFixed(2));
      acc.totalCentralSupport = Number((acc.totalCentralSupport + row.totalCentralSupport).toFixed(2));
      acc.totalCentralUcReceived = Number((acc.totalCentralUcReceived + row.totalCentralUcReceived).toFixed(2));
      acc.totalCentralUcReceivedCertOnly = Number((acc.totalCentralUcReceivedCertOnly + row.totalCentralUcReceivedCertOnly).toFixed(2));
      acc.totalStateUcReceived = Number((acc.totalStateUcReceived + row.totalStateUcReceived).toFixed(2));
      return acc;
    },
    {
      sanctioned: 0, dropped: 0, net: 0, completed: 0, functional: 0, wip: 0,
      notStarted: 0, tbd: 0, totalProjectCost: 0,
      totalCentralSupport: 0,
      totalCentralUcReceived: 0, totalCentralUcReceivedCertOnly: 0, totalStateUcReceived: 0,
    }
  );

  // The legacy portal's grand-total card was never migrated to the bills+PFMS "FIXED"
  // formula its year-wise rows use — it still reflects certificate-only UC receipts. Match
  // that (buggy but authoritative) legacy behavior for the overall total; each year row above
  // keeps the more complete, correct certificate+bills+PFMS figure.
  overall.totalCentralUcPending = toFixedNumber(pendingAmount(overall.totalCentralSupport, overall.totalCentralUcReceivedCertOnly));
  overall.totalStateUcPending = toFixedNumber(pendingAmount(
    Array.from(yearMap.values()).reduce((sum, row) => add(sum, row.totalStateSupport), D(0)),
    overall.totalStateUcReceived
  ));
  overall.pendingUcCr = toFixedNumber(div(overall.totalCentralUcPending, 100));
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

  Object.assign(overall, await getPmjvkUcBucketSums(filters));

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
    splitNigraniProjectsByOrganization(projects, filters);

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

/**
 * Unit status for the PMJVK (non-Nigrani) units list, first match wins:
 *   1 droppedUnit > 0                                   → Dropped
 *   2 noOfUnitsFunctional > 0                           → Functional
 *   3 Completed / CompletedNotFunctional > 0            → Completed
 *   4 noOfUnitsWorkInProgress > 0                       → WIP
 *   5 noOfUnitsNotStarted > 0                           → Not Started
 *   6 nigraniCurrentStatus = 'completed'                → Completed
 *   7 nigraniCurrentStatus = 'wip'                      → WIP
 *   8 nigraniCurrentStatus = 'notStarted'               → Not Started
 *   otherwise (all counts 0, no matching Nigrani status) → null: such a unit appears
 *   only under "All", not under a status-specific filter.
 * Geotagging (isGeotagged, lat/lng, Bhuvan photos) does not change the status.
 * buildUnitStatusWhere applies the same rule in SQL.
 */
const resolveUnitMapStatus = (unit) => {
  const counterStatus = getProjectUnitCounterStatus(unit);
  if (counterStatus) return counterStatus;
  const nigraniStatus = String(unit.nigraniCurrentStatus || "").trim().toLowerCase();
  if (nigraniStatus === "completed") return "Completed";
  if (nigraniStatus === "wip") return "WIP";
  if (nigraniStatus === "notstarted") return "Not Started";
  return null;
};

/** Nigrani map/list status: nigraniCurrentStatus, else the unit's PMJVK counts (Bhuvan-photo units). */
const resolveNigraniUnitMapStatus = (unit) => {
  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  const status = resolveNigraniEffectiveStatus(unit).toLowerCase();
  if (status === "completed") return "Completed";
  // isGeotagged = 1 means work has started: WIP, same as the dashboard counts
  if (status === "wip" || Number(unit.isGeotagged || 0) === 1) return "WIP";
  if (status === "new") return "New";
  if (status === "notstarted") return "Not Started";
  return "Not Started";
};

const buildUnitStatusWhere = (statusFilter) => {
  if (!statusFilter || statusFilter === "All") return null;
  const completedExpr = `(COALESCE("projectUnitDetails"."noOfUnitsCompleted", 0) + COALESCE("projectUnitDetails"."noOfUnitsCompletedNotFunctional", 0))`;
  const functionalExpr = `COALESCE("projectUnitDetails"."noOfUnitsFunctional", 0)`;
  const wipExpr = `COALESCE("projectUnitDetails"."noOfUnitsWorkInProgress", 0)`;
  const notDropped = `COALESCE("projectUnitDetails"."droppedUnit", 0) = 0`;
  const notStartedExpr = `COALESCE("projectUnitDetails"."noOfUnitsNotStarted", 0)`;
  const nigraniExpr = `LOWER(TRIM(COALESCE("projectUnitDetails"."nigraniCurrentStatus", '')))`;
  // Match resolveUnitMapStatus: functional is its own bucket and counter fields
  // take precedence over nigraniCurrentStatus.
  const noCounts = `${completedExpr} = 0 AND ${functionalExpr} = 0 AND ${wipExpr} = 0 AND ${notStartedExpr} = 0`;
  if (statusFilter === "Functional") {
    return db.sequelize.literal(`${notDropped} AND ${functionalExpr} > 0`);
  }
  if (statusFilter === "Completed") {
    // Completed includes Functional units (rows keep the finer "Functional" status label)
    return db.sequelize.literal(
      `${notDropped} AND (${completedExpr} > 0 OR ${functionalExpr} > 0 OR (${noCounts} AND ${nigraniExpr} = 'completed'))`
    );
  }
  if (statusFilter === "WIP") {
    return db.sequelize.literal(
      `${notDropped} AND ${completedExpr} = 0 AND ${functionalExpr} = 0 AND (${wipExpr} > 0 OR (${noCounts} AND ${nigraniExpr} = 'wip'))`
    );
  }
  if (statusFilter === "Not Started") {
    return db.sequelize.literal(
      `${notDropped} AND ${completedExpr} = 0 AND ${functionalExpr} = 0 AND ${wipExpr} = 0 AND (${notStartedExpr} > 0 OR ${nigraniExpr} = 'notstarted')`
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
  // nigraniCurrentStatus, else the unit's PMJVK counts — same as the dashboard counts
  const nigraniStatus = nigraniEffectiveStatusSql(`"projectUnitDetails"`);
  if (statusFilter === "Completed") {
    return db.sequelize.literal(
      `${notDropped} AND ${nigraniStatus} = 'completed'`
    );
  }
  if (statusFilter === "WIP") {
    return db.sequelize.literal(
      `${notDropped} AND (${nigraniStatus} = 'wip' OR COALESCE("projectUnitDetails"."isGeotagged", 0) = 1) AND ${nigraniStatus} <> 'completed'`
    );
  }
  if (statusFilter === "Not Started") {
    return db.sequelize.literal(
      `${notDropped} AND ${nigraniStatus} = 'notStarted' AND COALESCE("projectUnitDetails"."isGeotagged", 0) = 0`
    );
  }
  if (statusFilter === "New") {
    return db.sequelize.literal(
      `${notDropped} AND ${nigraniStatus} = 'new' AND COALESCE("projectUnitDetails"."isGeotagged", 0) = 0`
    );
  }
  if (statusFilter === "Overdue") {
    return db.sequelize.literal("1 = 0");
  }
  return null;
};

/**
 * Row status for the units list. A Functional unit is also a Completed unit, so:
 *   ?status=Completed  → it is listed and labelled "Completed"
 *   ?status=Functional → it is listed and labelled "Functional"
 *   no status / All    → it keeps its own "Functional" label (counts show it under both)
 */
const resolveUnitListStatus = (row, statusFilter) => {
  const status = resolveUnitMapStatus(row);
  if (status === "Functional" && statusFilter === "Completed") return "Completed";
  return status;
};

const mapPmjvkUnitGeoRow = (
  row,
  projectRow = {},
  statusFilter = null,
  includeProjectLocationIds = false
) => {
  const status = resolveUnitListStatus(row, statusFilter);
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
    firstImageUploadDate: readFirstImageUploadDate(row),
    status,
    attachments: (row.attachments || []).map(mapAttachmentInstance),
    project: {
      projectId: projectRow.legacyId || projectRow.Id,
      projectName: projectRow.projectName || row.titleOrProjectName || null,
      organization: projectRow.organization || row.organization || null,
      projectBlockName: projectRow.blockTownName || row.block?.name || null,
      projectDistrictName: projectRow.districtName || row.district?.name || null,
      projectStateName: projectRow.stateName || row.state?.name || null,
      ...(includeProjectLocationIds
        ? {
            projectDistrictId: projectRow.districtId ?? null,
            projectStateId: projectRow.stateId ?? null,
          }
        : {}),
      totalProjectCost: Number(projectRow.totalProjectCost || 0),
      status,
    },
  };
};

const shouldExcludePmjvkUnitProject = (project = {}) => {
  const msdpItemsName = project.msdpItemsName || "";
  const refSubItemsName = project.refSubItemsName || "";
  return (
    msdpItemsName.toUpperCase() === "IAY" ||
    refSubItemsName.toUpperCase() === "IAY" ||
    refSubItemsName.toUpperCase() === "CYBERGRAM"
  );
};

const shouldExcludePmjvkToBeDroppedUnits = (filters = {}) =>
  filters.isCPO === true || shouldExcludeToBeDroppedUnits(filters);

const buildPmjvkActiveUnitCondition = (
  isCPO,
  cpoAssignedProjectIds = []
) => {
  if (isCPO === true) {
    return db.sequelize.literal(
      `("projectUnitDetails"."isDeleted" IS NULL OR "projectUnitDetails"."isDeleted" = '0')`
    );
  }
  if (cpoAssignedProjectIds.length === 0) return { isDeleted: 0 };

  const projectIds = cpoAssignedProjectIds
    .map((projectId) => db.sequelize.escape(projectId))
    .join(", ");
  return db.sequelize.literal(`(
    "projectUnitDetails"."isDeleted" = '0'
    OR (
      "projectUnitDetails"."isDeleted" IS NULL
      AND "projectUnitDetails"."projectId" IN (${projectIds})
    )
  )`);
};

const getPmjvkLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = (page - 1) * size;

  // Base stats honor standard filters incl. minCost/maxCost/minUnitCost/excludeCgoProjects
  const projects = await getPmjvkBaseStatsData(filters);
  const cpoAssignedProjectIdSet = new Set(
    filters.isCPO === true ? [] : await getCpoAssignedProjectIds()
  );

  // Completed / WIP / Not Started are decided per unit (resolveUnitMapStatus, applied in SQL
  // by buildUnitStatusWhere), so for them every project stays in and only the unit filter
  // narrows the list. A project-level bucket here would drop projects whose units match.
  // Other statuses (TBD, Overdue) have no unit rule and keep the project-level check.
  const unitLevelStatus = ["Completed", "Functional", "WIP", "Not Started"].includes(filters.status);

  const matchingProjectIds = [];
  const matchingCpoProjectIds = [];
  const projectMap = {};
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);
  for (const p of projects) {
    const isCpoAssignedProject =
      filters.isCPO === true || cpoAssignedProjectIdSet.has(p.Id);

    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      continue;
    }

    if (!unitLevelStatus) {
      const { matchesFilter } = getStatusAndScale(p, filters.status);
      if (!matchesFilter) continue;
    }

    if (shouldExcludePmjvkUnitProject(p)) continue;

    matchingProjectIds.push(p.Id);
    if (isCpoAssignedProject) matchingCpoProjectIds.push(p.Id);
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
    buildPmjvkActiveUnitCondition(
      filters.isCPO,
      matchingCpoProjectIds
    ),
    { projectId: { [db.Sequelize.Op.in]: matchingProjectIds } },
    // Dropped units must not appear as map pins (they look like "Not Started")
    db.sequelize.literal(`COALESCE("projectUnitDetails"."droppedUnit", 0) = 0`),
  ];
  if (shouldExcludePmjvkToBeDroppedUnits(filters)) {
    baseUnitWhereAnd.push(db.sequelize.literal(buildNotToBeDroppedUnitSql(`"projectUnitDetails"`)));
  }
  if (hasFilterValue(filters.organization)) {
    baseUnitWhereAnd.push({ organization: String(filters.organization).trim() });
  }
  const unitStatusWhere = buildUnitStatusWhere(filters.status);
  if (unitStatusWhere) baseUnitWhereAnd.push(unitStatusWhere);
  appendFirstImageUploadDateFilter(baseUnitWhereAnd, filters);

  const stateWhere = [
    ...baseUnitWhereAnd,
    db.sequelize.literal(NIGRANI_STATE_ORG_SQL),
  ];
  const cgoWhere = [
    ...baseUnitWhereAnd,
    db.sequelize.literal(NIGRANI_CGO_ORG_SQL),
  ];

  const fetchUnitsPage =
    filters.isCPO === true
      ? fetchCpoPmjvkUnitsPage
      : fetchPmjvkUnitsPage;
  const [stateResult, cgoResult] = await Promise.all([
    fetchUnitsPage({
      unitWhereConditions: stateWhere,
      projectMap,
      page,
      size,
      offset,
      statusFilter: filters.status,
      includeProjectLocationIds: filters.isCPO === true,
    }),
    fetchUnitsPage({
      unitWhereConditions: cgoWhere,
      projectMap,
      page,
      size,
      offset,
      statusFilter: filters.status,
      includeProjectLocationIds: filters.isCPO === true,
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

const UNIT_HAS_VIDEO_SQL = `EXISTS (
  SELECT 1
  FROM attachments a
  WHERE a."entityId" = "projectUnitDetails"."Id"
    AND a."attachmentType" = 'video'
)`;

const UNIT_HAS_NO_VIDEO_SQL = `NOT EXISTS (
  SELECT 1
  FROM attachments a
  WHERE a."entityId" = "projectUnitDetails"."Id"
    AND a."attachmentType" = 'video'
)`;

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

const firstUploadAtSql = (attachmentType) => `(
  SELECT MIN(a."createdAt")
  FROM attachments a
  WHERE a."entityId" = "projectUnitDetails"."Id"
    AND a."attachmentType" = '${attachmentType}'
)`;

const firstUploadPathSql = (attachmentType) => `(
  SELECT a."path"
  FROM attachments a
  WHERE a."entityId" = "projectUnitDetails"."Id"
    AND a."attachmentType" = '${attachmentType}'
    AND a."createdAt" IS NOT DISTINCT FROM (
      SELECT MIN(a2."createdAt")
      FROM attachments a2
      WHERE a2."entityId" = "projectUnitDetails"."Id"
        AND a2."attachmentType" = '${attachmentType}'
    )
  ORDER BY a."Id" ASC
  LIMIT 1
)`;

const FIRST_IMAGE_UPLOAD_AT_SQL = firstUploadAtSql("image");
const FIRST_VIDEO_UPLOAD_AT_SQL = firstUploadAtSql("video");
const FIRST_IMAGE_PATH_SQL = firstUploadPathSql("image");
const FIRST_VIDEO_PATH_SQL = firstUploadPathSql("video");

const firstImageUploadDateAttribute = [
  db.sequelize.literal(FIRST_IMAGE_UPLOAD_AT_SQL),
  "firstImageUploadDate",
];

const firstVideoUploadDateAttribute = [
  db.sequelize.literal(FIRST_VIDEO_UPLOAD_AT_SQL),
  "firstVideoUploadDate",
];

const firstImagePathAttribute = [
  db.sequelize.literal(FIRST_IMAGE_PATH_SQL),
  "firstImagePath",
];

const firstVideoPathAttribute = [
  db.sequelize.literal(FIRST_VIDEO_PATH_SQL),
  "firstVideoPath",
];

const nigraniUnitMediaAttributes = [
  firstImageUploadDateAttribute,
  firstVideoUploadDateAttribute,
  firstImagePathAttribute,
  firstVideoPathAttribute,
];

const readLiteralValue = (row, attribute) =>
  row.get ? row.get(attribute) : row[attribute];

const readUploadDate = (row, attribute) => {
  const value = readLiteralValue(row, attribute);
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
};

const readFirstImageUploadDate = (row) => readUploadDate(row, "firstImageUploadDate");

const readFirstVideoUploadDate = (row) => readUploadDate(row, "firstVideoUploadDate");

const readAttachmentPath = (row, attribute) => {
  const value = readLiteralValue(row, attribute);
  if (value == null || String(value).trim() === "") return null;
  return String(value);
};

/** True when the unit has any attachment with attachmentType video. */
const readIsFunctional = (row) =>
  readFirstVideoUploadDate(row) != null ||
  readAttachmentPath(row, "firstVideoPath") != null;

const parseUploadDateBound = (value, fieldName) => {
  if (!hasFilterValue(value)) return null;
  const raw = String(value).trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const isMax = fieldName.startsWith("max");
  const parsed = new Date(
    dateOnly
      ? isMax
        ? `${raw}T23:59:59.999Z`
        : `${raw}T00:00:00.000Z`
      : raw
  );
  if (Number.isNaN(parsed.getTime())) {
    const error = new Error(`Invalid ${fieldName}`);
    error.statusCode = 400;
    throw error;
  }
  return parsed;
};

const appendUploadDateFilter = (conditions, filters, atSql, minField, maxField) => {
  const min = parseUploadDateBound(filters[minField], minField);
  const max = parseUploadDateBound(filters[maxField], maxField);
  if (min && max && min > max) {
    const error = new Error(`${minField} cannot be after ${maxField}`);
    error.statusCode = 400;
    throw error;
  }
  if (!min && !max) return;
  const sql = min && max
    ? `${atSql} BETWEEN ${db.sequelize.escape(min.toISOString())} AND ${db.sequelize.escape(max.toISOString())}`
    : min
      ? `${atSql} >= ${db.sequelize.escape(min.toISOString())}`
      : `${atSql} <= ${db.sequelize.escape(max.toISOString())}`;
  conditions.push(db.sequelize.literal(sql));
};

const appendFirstImageUploadDateFilter = (conditions, filters) =>
  appendUploadDateFilter(
    conditions,
    filters,
    FIRST_IMAGE_UPLOAD_AT_SQL,
    "minFirstImageUploadDate",
    "maxFirstImageUploadDate"
  );

const appendFirstVideoUploadDateFilter = (conditions, filters) =>
  appendUploadDateFilter(
    conditions,
    filters,
    FIRST_VIDEO_UPLOAD_AT_SQL,
    "minFirstVideoUploadDate",
    "maxFirstVideoUploadDate"
  );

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
    isGeoTagged: Number(row.isGeotagged) === 1 || row.hasBhuvanPhoto === true || row.hasBhuvanPhoto === "true" || row.get?.("hasBhuvanPhoto") === true,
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
    firstImageUploadDate: readFirstImageUploadDate(row),
    firstVideoUploadDate: readFirstVideoUploadDate(row),
    firstImagePath: readAttachmentPath(row, "firstImagePath"),
    firstVideoPath: readAttachmentPath(row, "firstVideoPath"),
    isFunctional: readIsFunctional(row),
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

// Unit columns read by the map/list row mappers (mapPmjvkUnitGeoRow / mapNigraniUnitGeoRow
// and their status resolvers). Loading every column of projectUnitDetails (plus full
// block/district/state rows) for up to 10,000 units, for several status filters at once on
// a cold cache, ran the pod out of heap.
const UNIT_LIST_ATTRIBUTES = [
  "Id", "projectId", "unitCode", "unitId", "titleOrProjectName", "lat", "lng", "pincode",
  "isGeotagged", "departmentName", "organization", "nameOfTheExecutingDepartment",
  "address", "completeAddress", "projectDurationMonths", "noOfUnitsCompleted",
  "noOfUnitsCompletedNotFunctional", "noOfUnitsFunctional", "noOfUnitsWorkInProgress",
  "noOfUnitsNotStarted", "droppedUnit", "unitCost", "nigraniCurrentStatus", "createdAt",
  "blockId", "districtId", "stateId",
];
// Fields of mapAttachmentInstance (attachmentType is also read by resolveUnitMapStatus)
const UNIT_ATTACHMENT_ATTRIBUTES = ["Id", "entityId", "entityType", "attachmentType", "name", "path"];

const fetchCpoPmjvkUnitsPage = async ({
  unitWhereConditions,
  projectMap,
  page,
  size,
  offset,
  statusFilter = null,
}) => {
  const districtPartition =
    `PARTITION BY "project"."stateId", "project"."districtId"`;
  const rankedRows = await db.projectUnitDetails.findAll({
    attributes: [
      "Id",
      "projectId",
      [
        db.Sequelize.literal(
          `ROW_NUMBER() OVER (${districtPartition} ORDER BY "projectUnitDetails"."createdAt" DESC, "projectUnitDetails"."Id" ASC)`
        ),
        "districtRowNumber",
      ],
      [
        db.Sequelize.literal(`COUNT(*) OVER (${districtPartition})`),
        "districtTotal",
      ],
      [db.Sequelize.col("project.stateId"), "projectStateId"],
      [db.Sequelize.col("project.districtId"), "projectDistrictId"],
    ],
    where: {
      [db.Sequelize.Op.and]: unitWhereConditions,
    },
    include: [
      {
        model: db.projects,
        as: "project",
        attributes: [],
        required: true,
      },
    ],
    order: [
      ["createdAt", "DESC"],
      ["Id", "ASC"],
    ],
    raw: true,
    subQuery: false,
  });

  const districtCounts = new Map();
  for (const row of rankedRows) {
    const stateId = row.projectStateId ?? null;
    const districtId = row.projectDistrictId ?? null;
    const key = `${stateId ?? "__null__"}:${districtId ?? "__null__"}`;
    if (!districtCounts.has(key)) {
      const project = projectMap[row.projectId] || {};
      const total = Number(row.districtTotal || 0);
      districtCounts.set(key, {
        stateId,
        districtId,
        stateName: project.stateName || "Unknown",
        districtName: project.districtName || "Unknown",
        total,
        page,
        size,
        totalPages: total > 0 ? Math.ceil(total / size) : 0,
        returned: 0,
      });
    }
  }

  const selectedIds = [];
  for (const row of rankedRows) {
    const rowNumber = Number(row.districtRowNumber);
    if (rowNumber > offset && rowNumber <= offset + size) {
      selectedIds.push(row.Id);
      const key = `${row.projectStateId ?? "__null__"}:${row.projectDistrictId ?? "__null__"}`;
      const district = districtCounts.get(key);
      if (district) district.returned += 1;
    }
  }

  const pageResult = selectedIds.length
    ? await fetchPmjvkUnitsPage({
        unitWhereConditions: [
          ...unitWhereConditions,
          { Id: { [db.Sequelize.Op.in]: selectedIds } },
        ],
        projectMap,
        page: 1,
        size: selectedIds.length,
        offset: 0,
        statusFilter,
        includeProjectLocationIds: true,
      })
    : {
        unitsList: [],
      };

  const byDistrict = [...districtCounts.values()].sort(
    (first, second) =>
      first.stateName.localeCompare(second.stateName) ||
      first.districtName.localeCompare(second.districtName)
  );
  const total = byDistrict.reduce((sum, district) => sum + district.total, 0);
  return {
    unitsList: pageResult.unitsList,
    pagination: {
      total,
      page,
      size,
      totalPages: byDistrict.reduce(
        (maximum, district) => Math.max(maximum, district.totalPages),
        0
      ),
      returned: selectedIds.length,
      byDistrict,
    },
  };
};

const fetchPmjvkUnitsPage = async ({
  unitWhereConditions,
  projectMap,
  page,
  size,
  offset,
  statusFilter = null,
  includeProjectLocationIds = false,
}) => {
  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    attributes: [...UNIT_LIST_ATTRIBUTES, firstImageUploadDateAttribute],
    where: {
      [db.Sequelize.Op.and]: unitWhereConditions,
    },
    include: [
      { model: db.blocks, as: "block", attributes: ["Id", "name"], required: false },
      { model: db.districts, as: "district", attributes: ["Id", "name"], required: false },
      { model: db.states, as: "state", attributes: ["Id", "name"], required: false },
      {
        model: db.attachments,
        as: "attachments",
        attributes: UNIT_ATTACHMENT_ATTRIBUTES,
        separate: includeProjectLocationIds,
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
    subQuery: false,
  });

  return {
    unitsList: rows.map((row) =>
      mapPmjvkUnitGeoRow(
        row,
        projectMap[row.projectId] || {},
        statusFilter,
        includeProjectLocationIds
      )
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
    attributes: [
      ...UNIT_LIST_ATTRIBUTES,
      ...nigraniUnitMediaAttributes,
      [db.sequelize.literal(nigraniBhuvanPhotoSql(`"projectUnitDetails"`)), "hasBhuvanPhoto"],
    ],
    where: {
      [db.Sequelize.Op.and]: unitWhereConditions,
    },
    include: [
      { model: db.blocks, as: "block", attributes: ["Id", "name"], required: false },
      { model: db.districts, as: "district", attributes: ["Id", "name"], required: false },
      { model: db.states, as: "state", attributes: ["Id", "name"], required: false },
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
        attributes: UNIT_ATTACHMENT_ATTRIBUTES,
        required: false,
        where: {
          entityType: {
            [db.Sequelize.Op.in]: ["PROJECT_UNIT", "PROJECT_UNIT_IMAGE"],
          },
        },
      },
    ],
    order: [["createdAt", "DESC"], ["Id", "DESC"]],
    distinct: true,
    subQuery: false,
  };

  let count;
  let rows;
  if (size != null) {
    // Pick the page's unit Ids first, on the unit table alone, then load just those units
    // with their attachments. Paging the full query applied LIMIT to unit × attachment rows
    // (a page could hold fewer units than its size) and computed the first-image/video
    // subqueries for every matching unit before sorting: the Completed list took over 3 min
    // and hit the statement timeout. The where conditions only use projectUnitDetails columns.
    const where = query.where;
    const [total, pageIds] = await Promise.all([
      db.projectUnitDetails.count({ where }),
      db.projectUnitDetails.findAll({
        attributes: ["Id"],
        where,
        order: query.order,
        limit: size,
        offset,
        raw: true,
      }),
    ]);
    count = total;
    rows = pageIds.length
      ? await db.projectUnitDetails.findAll({
          ...query,
          where: { Id: { [db.Sequelize.Op.in]: pageIds.map((r) => r.Id) } },
        })
      : [];
  } else {
    ({ count, rows } = await db.projectUnitDetails.findAndCountAll(query));
  }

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

// Unit filters shared by the paginated Nigrani units list and its Excel export.
// Returns null when no project matches.
const buildNigraniUnitsScope = async (filters = {}) => {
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

  if (matchingProjectIds.length === 0) return null;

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
    baseUnitWhereConditions.push(nigraniNonGeotaggedUnitWhere());
  }

  appendFirstImageUploadDateFilter(baseUnitWhereConditions, filters);
  appendFirstVideoUploadDateFilter(baseUnitWhereConditions, filters);

  if (filters.isFunctional === "true") {
    baseUnitWhereConditions.push(db.sequelize.literal(UNIT_HAS_VIDEO_SQL));
  } else if (filters.isFunctional === "false") {
    baseUnitWhereConditions.push(db.sequelize.literal(UNIT_HAS_NO_VIDEO_SQL));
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
    // A state without an organization filter shows its state-executed units only
    ...(shouldExcludeNigraniCgo(filters) ? [db.sequelize.literal("FALSE")] : []),
  ];

  return { projectMap, stateWhere, cgoWhere };
};

const getNigraniLegacyDashboardProjectUnitsPaginated = async (filters = {}) => {
  const isExport = String(filters.export).toLowerCase() === "true";
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = isExport
    ? null
    : Math.min(100000, Math.max(1, parseInt(filters.size, 10) || 1000));
  const offset = isExport ? null : (page - 1) * size;

  const scope = await buildNigraniUnitsScope(filters);
  if (!scope) {
    return {
      unitsList: [],
      pagination: emptyUnitsPagination(page, size),
      cgoUnitsList: [],
      cgoUnitsPagination: emptyUnitsPagination(page, size),
    };
  }
  const { projectMap, stateWhere, cgoWhere } = scope;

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

const NIGRANI_EXPORT_BATCH_SIZE = 2000;

// First image / video upload dates for a batch of units in one grouped query — as per-row
// subqueries (nigraniUnitMediaAttributes) they searched attachments four times per unit.
// Same definitions as FIRST_IMAGE_UPLOAD_AT_SQL / FIRST_VIDEO_UPLOAD_AT_SQL.
const loadNigraniExportMedia = async (unitIds) => {
  const rows = await db.sequelize.query(
    `SELECT a."entityId" AS "unitId",
            MIN(a."createdAt") FILTER (WHERE a."attachmentType" = 'image') AS "firstImage",
            MIN(a."createdAt") FILTER (WHERE a."attachmentType" = 'video') AS "firstVideo",
            BOOL_OR(a."attachmentType" = 'video') AS "hasVideo"
     FROM attachments a
     WHERE a."entityId" IN (:unitIds)
       AND a."attachmentType" IN ('image', 'video')
     GROUP BY a."entityId"`,
    { replacements: { unitIds }, type: db.Sequelize.QueryTypes.SELECT }
  );
  return new Map(rows.map((r) => [r.unitId, r]));
};

// Excel export of the Nigrani units list, in batches: loading every unit at once (with all
// columns and every attachment row joined in) ran the backend out of memory ("JavaScript
// heap out of memory"). Each batch has only what the export needs and is handed to
// onBatch(units, { isCgo }) before the next is read. State units come first, then CGO units,
// newest first like the on-screen list.
// Batches continue from the last unit read (keyset) rather than by OFFSET, which re-read
// every earlier unit and made each batch slower than the one before.
const forEachNigraniExportUnitBatch = async (filters, onBatch) => {
  const scope = await buildNigraniUnitsScope(filters);
  if (!scope) return;
  const { projectMap, stateWhere, cgoWhere } = scope;

  for (const [where, isCgo] of [[stateWhere, false], [cgoWhere, true]]) {
    let lastId = null;
    for (;;) {
      // Compared in SQL against the stored row, so createdAt keeps its full precision
      const after = lastId
        ? [db.sequelize.literal(
            `("projectUnitDetails"."createdAt", "projectUnitDetails"."Id") < (
               SELECT c."createdAt", c."Id" FROM "projectUnitDetails" c
               WHERE c."Id" = ${db.sequelize.escape(lastId)})`
          )]
        : [];
      const rows = await db.projectUnitDetails.findAll({
        attributes: [
          "Id", "projectId", "unitCode", "unitId", "titleOrProjectName", "unitCost",
          "lat", "lng", "isGeotagged", "nigraniCurrentStatus", "droppedUnit", "createdAt",
          "noOfUnitsCompleted", "noOfUnitsCompletedNotFunctional", "noOfUnitsFunctional",
          "noOfUnitsWorkInProgress", "noOfUnitsNotStarted",
          [db.sequelize.literal(nigraniBhuvanPhotoSql(`"projectUnitDetails"`)), "hasBhuvanPhoto"],
        ],
        where: { [db.Sequelize.Op.and]: [...where, ...after] },
        include: [
          { model: db.blocks, as: "block", attributes: ["name"], required: false },
          { model: db.districts, as: "district", attributes: ["name"], required: false },
          { model: db.states, as: "state", attributes: ["name"], required: false },
          {
            model: db.projects,
            as: "project",
            required: false,
            attributes: ["Id", "projectName"],
            include: [
              { model: db.sectors, as: "sector", attributes: ["name"], required: false },
              { model: db.projectTypes, as: "projectType", attributes: ["name"], required: false },
              { model: db.cgos, as: "cgo", attributes: ["name"], required: false },
              { model: db.financialYears, as: "approvalFinancialYear", attributes: ["value"], required: false },
            ],
          },
        ],
        // Newest first; Id breaks createdAt ties so the keyset never skips or repeats a unit
        order: [["createdAt", "DESC"], ["Id", "DESC"]],
        limit: NIGRANI_EXPORT_BATCH_SIZE,
      });
      if (!rows.length) break;

      const media = await loadNigraniExportMedia(rows.map((row) => row.Id));
      for (const row of rows) {
        const m = media.get(row.Id);
        row.setDataValue("firstImageUploadDate", m?.firstImage ?? null);
        row.setDataValue("firstVideoUploadDate", m?.firstVideo ?? null);
        // Only its presence is read (isFunctional = the unit has a video); paths aren't exported
        row.setDataValue("firstVideoPath", m?.hasVideo ? "video" : null);
      }

      await onBatch(
        rows.map((row) => mapNigraniUnitGeoRow(row, projectMap[row.projectId] || {})),
        { isCgo }
      );
      if (rows.length < NIGRANI_EXPORT_BATCH_SIZE) break;
      lastId = rows[rows.length - 1].Id;
    }
  }
};

const getPmjvkStatewiseAspirationalBlockCounts = async (filters = {}) => {
  const focusPrograms = normalizeFocusPrograms(filters.focusPrograms);
  const isCpoScoped = filters.isCPO === true;
  if (focusPrograms.length) {
    const focusConditions = focusPrograms.map((program) => {
      if (program === "ABP") return `COALESCE(b."isABP", 0) = 1`;
      const flag = program === "ADP" ? "isADP" : "isPMDDKY";
      return `COALESCE(d."${flag}", 0) = 1`;
    });
    const locationFilters = [];
    const replacements = {};
    if (isCpoScoped) {
      locationFilters.push(
        buildCpoAssignedDistrictFilterSql('d."Id"', filters.cpoProjectIds)
      );
      if (hasFilterValue(filters.stateId)) {
        locationFilters.push('s."Id" = :stateId');
        replacements.stateId = String(filters.stateId).trim();
      }
      if (hasFilterValue(filters.districtId)) {
        locationFilters.push('d."Id" = :districtId');
        replacements.districtId = String(filters.districtId).trim();
      }
    }
    const locationConditions = locationFilters.length
      ? `WHERE ${locationFilters.join(" AND ")}`
      : "";
    const rows = await db.sequelize.query(
      `SELECT s."name" AS "stateName",
         s."Id" AS "stateId",
         COUNT(DISTINCT CASE
           WHEN ${focusConditions.join(" OR ")} THEN b."Id"
         END) AS "aspirationalBlockCount"
       FROM public.states s
       LEFT JOIN public.districts d ON d."stateId" = s."Id"
       LEFT JOIN public.blocks b ON b."districtId" = d."Id"
       ${locationConditions}
       GROUP BY s."Id", s."name"
       ORDER BY s."name" ASC`,
      {
        type: db.Sequelize.QueryTypes.SELECT,
        replacements,
      }
    );
    return rows.map((row) => ({
      stateName: row.stateName,
      stateId: row.stateId,
      aspirationalBlockCount: parseInt(row.aspirationalBlockCount || 0, 10),
    }));
  }

  const states = await db.states.findAll({
    where: isCpoScoped && hasFilterValue(filters.stateId)
      ? { Id: String(filters.stateId).trim() }
      : undefined,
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
        required: isCpoScoped,
        where: isCpoScoped
          ? {
              [db.Sequelize.Op.and]: [
                db.sequelize.literal(
                  buildCpoAssignedDistrictFilterSql(
                    '"districts"."Id"',
                    filters.cpoProjectIds
                  )
                ),
                ...(hasFilterValue(filters.districtId)
                  ? [{ Id: String(filters.districtId).trim() }]
                  : []),
              ],
            }
          : undefined,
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

// Drill-down behind the summary's "CURRENT STATUS" year-wise table: lists the projects of one
// approval year that contribute to a status column. Built from the same per-project base stats
// and the same unit fields as getPmjvkLegacyYearwiseUcStatus, so the clicked count equals the
// sum of this list's status units. Financial values are in Lakhs.
const YEARWISE_STATUS_UNIT_FIELD = {
  Completed: "unitsCompleted",
  Functional: "functionalUnits",
  WIP: "wipUnits",
  "Not Started": "notStartedUnits",
  TBD: "tbdUnits",
};
// "Pending" lists projects behind the Pending Works column instead of a unit-status column
const PENDING_STATUS = "Pending";

// Utilization pending per project (Lakhs). Central uses the Pending Works formula of the
// year-wise table: Central Share - (UC Approved + Bill); state has no bills.
const getProjectUtilizationPending = (p) => {
  const centralBillLakh = add(rupeesToLakhs(p.billsCentralShareRupees), rupeesToLakhs(p.pfmsCentralShareRupees));
  return {
    central: D(p.centralSupport || 0).minus(add(p.totalCentralUcReceived || 0, centralBillLakh)),
    state: D(p.stateSupport || 0).minus(p.totalStateUcReceived || 0),
  };
};

const getPmjvkYearwiseStatusProjects = async (filters = {}) => {
  const approvalYear = String(filters.approvalYear || "").trim();
  const status = String(filters.status || "Completed").trim();
  const isPending = status === PENDING_STATUS;
  const unitField = YEARWISE_STATUS_UNIT_FIELD[status];
  if (!approvalYear) {
    const error = new Error("approvalYear is required");
    error.statusCode = 400;
    throw error;
  }
  if (!unitField && !isPending) {
    const error = new Error(`status must be one of ${[...Object.keys(YEARWISE_STATUS_UNIT_FIELD), PENDING_STATUS].join(", ")}`);
    error.statusCode = 400;
    throw error;
  }
  const page = Math.max(1, parseInt(filters.page, 10) || 1);
  const size = Math.min(1000, Math.max(1, parseInt(filters.size, 10) || 10));
  const projectIdSearch = String(filters.projectId || "").trim().toUpperCase();

  // Same project set as the summary table (status/year are applied here, not in the base query)
  const { status: _status, approvalYear: _year, projectId: _pid, page: _p, size: _s, ...baseFilters } = filters;
  const projects = await getPmjvkBaseStatsData(baseFilters);
  const excludeCgoProjects = hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);

  const yearProjects = projects.filter((p) => {
    if (excludeCgoProjects && p.organization && !["state", "State", "STATE"].includes(String(p.organization).trim())) {
      return false;
    }
    return (p.approvalFyValue || "Unknown") === approvalYear;
  });

  const summary = yearProjects.reduce(
    (acc, p) => {
      acc.approved += parseFloat(p.nUnits || 0) - parseFloat(p.droppedUnits || 0);
      acc.completed += parseFloat(p.unitsCompleted || 0);
      acc.functional += parseFloat(p.functionalUnits || 0);
      acc.wip += parseFloat(p.wipUnits || 0);
      acc.notStarted += parseFloat(p.notStartedUnits || 0);
      acc.tbd += parseFloat(p.tbdUnits || 0);
      return acc;
    },
    { approved: 0, completed: 0, functional: 0, wip: 0, notStarted: 0, tbd: 0 }
  );

  let matching = isPending
    ? yearProjects.filter((p) => getProjectUtilizationPending(p).central.gt(0))
    : yearProjects.filter((p) => parseFloat(p[unitField] || 0) > 0);

  // Project Id search needs projectUniqueId, which base stats does not carry
  const idRows = matching.length
    ? await db.projects.findAll({
        attributes: ["Id", "projectUniqueId", "updatedAt"],
        where: { Id: { [db.Sequelize.Op.in]: matching.map((p) => p.Id) } },
        raw: true,
      })
    : [];
  const idMap = new Map(idRows.map((r) => [r.Id, r]));
  if (projectIdSearch) {
    matching = matching.filter((p) =>
      String(idMap.get(p.Id)?.projectUniqueId || "").toUpperCase().includes(projectIdSearch)
    );
  }
  matching.sort((a, b) =>
    String(idMap.get(a.Id)?.projectUniqueId || "").localeCompare(String(idMap.get(b.Id)?.projectUniqueId || ""))
  );

  const total = matching.length;
  const offset = (page - 1) * size;
  const projectsList = matching.slice(offset, offset + size).map((p, i) => {
    const centralSupport = D(p.centralSupport || 0);
    const stateSupport = D(p.stateSupport || 0);
    const centralUcReceived = D(p.totalCentralUcReceived || 0);
    const stateUcReceived = D(p.totalStateUcReceived || 0);
    const utilizationPending = getProjectUtilizationPending(p);
    return {
      slNo: offset + i + 1,
      Id: p.Id,
      projectId: idMap.get(p.Id)?.projectUniqueId || p.legacyId || p.Id,
      projectName: p.projectName || null,
      stateName: p.stateName || null,
      districtName: p.districtName || null,
      netUnits: parseFloat(p.nUnits || 0) - parseFloat(p.droppedUnits || 0),
      statusUnits: unitField ? parseFloat(p[unitField] || 0) : null,
      // "Physical Status" column (e.g. WIP: 1 / Comp: 1); each count can open the units drill-down
      physicalStatus: {
        completed: parseFloat(p.unitsCompleted || 0),
        functional: parseFloat(p.functionalUnits || 0),
        wip: parseFloat(p.wipUnits || 0),
        notStarted: parseFloat(p.notStartedUnits || 0),
        tbd: parseFloat(p.tbdUnits || 0),
      },
      utilizationPending: {
        central: toFixedNumber(utilizationPending.central),
        state: toFixedNumber(utilizationPending.state),
      },
      projectCost: toFixedNumber(p.totalProjectCost || 0),
      funding: { central: toFixedNumber(centralSupport), state: toFixedNumber(stateSupport) },
      ucReceived: { central: toFixedNumber(centralUcReceived), state: toFixedNumber(stateUcReceived) },
      ucPercentage: {
        central: toFixedNumber(percent(centralUcReceived, centralSupport)),
        state: toFixedNumber(percent(stateUcReceived, stateSupport)),
      },
      lastUpdated: idMap.get(p.Id)?.updatedAt || null,
    };
  });

  return {
    approvalYear,
    status,
    summary,
    projectsList,
    pagination: { total, page, size, totalPages: total > 0 ? Math.ceil(total / size) : 0 },
  };
};

// Per-unit drill-down counts, with Functional separated from Completed.
const UNIT_STATUS_COUNT_SQL = {
  Completed: `COALESCE("projectUnitDetails"."noOfUnitsCompleted", 0) + COALESCE("projectUnitDetails"."noOfUnitsCompletedNotFunctional", 0)`,
  Functional: `COALESCE("projectUnitDetails"."noOfUnitsFunctional", 0)`,
  WIP: `COALESCE("projectUnitDetails"."noOfUnitsWorkInProgress", 0)`,
  "Not Started": `COALESCE("projectUnitDetails"."noOfUnitsNotStarted", 0)`,
  TBD: `COALESCE("projectUnitDetails"."noOfUnitsTobedropped", 0)`,
};

// Unit drill-down behind a project's status units in getPmjvkYearwiseStatusProjects
const getPmjvkProjectStatusUnits = async (filters = {}) => {
  const projectId = String(filters.projectId || "").trim();
  const status = String(filters.status || "Completed").trim();
  const countSql = UNIT_STATUS_COUNT_SQL[status];
  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }
  if (!countSql) {
    const error = new Error(`status must be one of ${Object.keys(UNIT_STATUS_COUNT_SQL).join(", ")}`);
    error.statusCode = 400;
    throw error;
  }

  // Accept either the internal Id or the projectUniqueId shown on screen (e.g. BRHL20090019)
  const projectWhere = {
    [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
  };
  if (filters.isCPO === true) {
    projectWhere[db.Sequelize.Op.and] = [
      db.sequelize.literal(
        buildCpoAssignedProjectFilterSql(
          '"projects"."Id"',
          filters.cpoProjectIds
        )
      ),
    ];
    if (hasFilterValue(filters.stateId)) {
      projectWhere.stateId = filters.stateId;
    }
    if (hasFilterValue(filters.districtId)) {
      projectWhere.districtId = filters.districtId;
    }
  }
  const project = await db.projects.findOne({
    where: projectWhere,
    attributes: ["Id", "projectUniqueId", "legacyId", "projectName", "stateName", "districtName"],
    include: [
      { model: db.projectFinancialDetails, as: "financialDetails", attributes: ["totalProjectCost"], required: false },
      { model: db.financialYears, as: "approvalFinancialYear", attributes: ["value"], required: false },
      { model: db.states, as: "state", attributes: ["name"], required: false },
      { model: db.districts, as: "district", attributes: ["name"], required: false },
      { model: db.sectors, as: "sector", attributes: ["name"], required: false },
      { model: db.projectTypes, as: "projectType", attributes: ["name"], required: false },
      { model: db.projectSubTypes, as: "projectSubType", attributes: ["name"], required: false },
    ],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  const units = await db.projectUnitDetails.findAll({
    attributes: ["Id", "unitCode", "unitId", "unitCost", [db.sequelize.literal(`(${countSql})`), "statusUnitCount"]],
    where: {
      [db.Sequelize.Op.and]: [
        { projectId: project.Id },
        db.sequelize.literal(`("projectUnitDetails"."isDeleted" IS NULL OR "projectUnitDetails"."isDeleted" = '0')`),
        db.sequelize.literal(`(${countSql}) > 0`),
      ],
    },
    order: [["unitCode", "DESC"]],
    raw: true,
  });

  const sector = project.sector?.name || null;
  const projectType = project.projectType?.name || null;
  const projectSubType = project.projectSubType?.name || null;

  return {
    project: {
      Id: project.Id,
      projectId: project.projectUniqueId || project.legacyId || project.Id,
      projectName: project.projectName || null,
      stateName: project.stateName || project.state?.name || null,
      districtName: project.districtName || project.district?.name || null,
      approvalYear: project.approvalFinancialYear?.value || null,
      totalProjectCost: toFixedNumber(project.financialDetails?.totalProjectCost || 0, 3),
    },
    status,
    unitsList: units.map((u, i) => ({
      slNo: i + 1,
      Id: u.Id,
      unitId: u.unitCode || u.unitId || null,
      unitCost: toFixedNumber(u.unitCost || 0),
      unitNumber: parseFloat(u.statusUnitCount || 0),
      sector,
      projectType,
      projectSubType,
    })),
  };
};

module.exports = {
  getPmjvkYearwiseStatusProjects,
  getPmjvkProjectStatusUnits,
  getPmjvkLegacyDashboardSectorWise,
  getNigraniLegacyDashboardSectorWise,
  getPmjvkLegacyDashboardProjectUnitsPaginated,
  buildPmjvkActiveUnitCondition,
  shouldExcludePmjvkUnitProject,
  shouldExcludePmjvkToBeDroppedUnits,
  getNigraniLegacyDashboardProjectUnitsPaginated,
  forEachNigraniExportUnitBatch,
  getPmjvkLegacyStatewiseStatusCounts,
  getNigraniLegacyStatewiseStatusCounts,
  getPmjvkLegacyDistrictwiseStatusCounts,
  getNigraniLegacyDistrictwiseStatusCounts,
  getPmjvkLegacyYearwiseStatusCounts,
  getNigraniLegacyYearwiseStatusCounts,
  getPmjvkLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStatewiseGeotaggedBreakdown,
  getNigraniLegacyDistrictwiseGeotaggedBreakdown,
  getNigraniLegacyStateDistrictBlockwiseGeotaggedBreakdown,
  getPmjvkLegacyYearwiseUcStatus,
  getNigraniLegacyYearwiseUcStatus,
  getPmjvkStatewiseAspirationalBlockCounts
};

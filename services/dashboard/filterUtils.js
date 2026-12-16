const db = require("../../models");
const { Op } = db.Sequelize;
const { div } = require("../../utils/decimalMath");

const hasFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const normalizeFocusPrograms = (focusPrograms) => {
  const values = Array.isArray(focusPrograms) ? focusPrograms : [focusPrograms];
  return [...new Set(values
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim().toUpperCase())
    .filter((value) => ["ABP", "ADP", "PMDDKY"].includes(value)))];
};

const buildPmjvkFocusAreaCondition = (alias, focusPrograms, includeProjectUnits = true) => {
  const programs = normalizeFocusPrograms(focusPrograms);
  if (!programs.length) return "";

  const unitAlias = includeProjectUnits ? "focus_unit" : alias;
  const programConditions = programs.map((program) => {
    if (program === "ABP") {
      const blockCondition = `${alias}."blockId" IN (
        SELECT focus_block."Id"
        FROM public.blocks focus_block
        WHERE COALESCE(focus_block."isABP", 0) = 1
      )`;
      if (!includeProjectUnits) return blockCondition;
      return `(${blockCondition} OR EXISTS (
        SELECT 1
        FROM public."projectUnitDetails" ${unitAlias}
        JOIN public.blocks focus_unit_block ON focus_unit_block."Id" = ${unitAlias}."blockId"
        WHERE ${unitAlias}."projectId" = ${alias}."Id"
          AND COALESCE(focus_unit_block."isABP", 0) = 1
          AND (${unitAlias}."isDeleted" IS NULL OR ${unitAlias}."isDeleted" = '0')
      ))`;
    }

    const flag = program === "ADP" ? "isADP" : "isPMDDKY";
    const districtCondition = `${alias}."districtId" IN (
      SELECT focus_district."Id"
      FROM public.districts focus_district
      WHERE COALESCE(focus_district."${flag}", 0) = 1
    )`;
    if (!includeProjectUnits) return districtCondition;
    return `(${districtCondition} OR EXISTS (
      SELECT 1
      FROM public."projectUnitDetails" ${unitAlias}
      JOIN public.districts focus_unit_district
        ON focus_unit_district."Id" = ${unitAlias}."districtId"
      WHERE ${unitAlias}."projectId" = ${alias}."Id"
        AND COALESCE(focus_unit_district."${flag}", 0) = 1
        AND (${unitAlias}."isDeleted" IS NULL OR ${unitAlias}."isDeleted" = '0')
    ))`;
  });

  return `(${programConditions.join(" OR ")})`;
};

const buildPmjvkFocusAreaStateIdsSql = (focusPrograms) => {
  const programs = normalizeFocusPrograms(focusPrograms);
  if (!programs.length) return "";

  const stateConditions = programs.map((program) => {
    if (program === "ABP") {
      return `EXISTS (
        SELECT 1
        FROM public.blocks focus_block
        JOIN public.districts focus_district
          ON focus_district."Id" = focus_block."districtId"
        WHERE focus_district."stateId" = focus_state."Id"
          AND COALESCE(focus_block."isABP", 0) = 1
      )`;
    }
    const flag = program === "ADP" ? "isADP" : "isPMDDKY";
    return `EXISTS (
      SELECT 1
      FROM public.districts focus_district
      WHERE focus_district."stateId" = focus_state."Id"
        AND COALESCE(focus_district."${flag}", 0) = 1
    )`;
  });
  return `SELECT focus_state."Id"
    FROM public.states focus_state
    WHERE ${stateConditions.map((condition) => `(${condition})`).join(" OR ")}`;
};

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

const parseTruthyQueryFlag = (value) => {
  if (!hasFilterValue(value)) return false;
  const val = String(value).toLowerCase().trim();
  return val === "true" || val === "1";
};

// States/UTs left out when excludeUtProjects=true (matched on states.name, case-insensitive).
const UT_STATE_NAMES = [
  "Andaman & Nicobar",
  "CHANDIGARH",
  "DADRA AND NAGAR HAVELI",
  "DAMAN AND DIU",
  "DELHI",
  "LAKSHADWEEP",
  "THE DADRA AND NAGAR HAVELI",
  "LADAKH",
  "PONDICHERRY",
];

const shouldExcludeUtProjects = (filters = {}) =>
  parseTruthyQueryFlag(filters.excludeUtProjects);

const shouldExcludeToBeDroppedUnits = (filters = {}) =>
  parseTruthyQueryFlag(filters.excludeToBeDroppedUnits);

const applyCpoPmjvkExclusions = (filters = {}) =>
  filters.isCPO === true
    ? {
        ...filters,
        excludeToBeDroppedUnits: true,
        excludeCgoProjects: true,
      }
    : filters;

/** SQL: the project's state is not one of UT_STATE_NAMES. stateIdExpr is e.g. `p."stateId"`. */
const buildExcludeUtProjectsSql = (stateIdExpr) => `(
  ${stateIdExpr} IS NULL
  OR ${stateIdExpr} NOT IN (
    SELECT s_ut."Id" FROM public.states s_ut
    WHERE UPPER(TRIM(s_ut.name)) IN (${UT_STATE_NAMES.map((n) => db.sequelize.escape(n.toUpperCase())).join(", ")})
  )
)`;

/** SQL: the unit row is not marked to be dropped. unitAlias is e.g. `"unitDetails"`. */
const buildNotToBeDroppedUnitSql = (unitAlias) =>
  `COALESCE(${unitAlias}."noOfUnitsTobedropped", 0) <= 0`;

const DWS_RELATED_SECTOR_NAMES = ["DWS", "Drinking Water", "Sanitation"];
const OTHER_COMMUNITY_INFRA_RELATED_SECTOR_NAMES = [
  "Other Community Infrastructure",
  "Misc",
  "Others/Misc",
  "Renewable Energy",
  "Tourism",
  "Innovative",
  "Culture Centre",
];

const findSectorIdsByNames = async (names = []) => {
  if (!names.length) return [];
  const rows = await db.sectors.findAll({
    attributes: ["Id", "name"],
    where: { name: { [Op.in]: names } },
  });
  return rows.map((r) => r.Id);
};

/**
 * Expands composite dashboard sectors into the related sector ids used on projects.
 * - DWS → DWS + Drinking Water + Sanitation
 * - Other Community Infrastructure → OCI + Misc + Others/Misc + Renewable Energy + Tourism + Innovative + Culture Centre
 * - else → [sectorId]
 */
const resolveExpandedSectorIds = async (sectorId) => {
  if (!hasFilterValue(sectorId)) return null;

  const id = String(sectorId).trim();
  const sector = await db.sectors.findByPk(id, { attributes: ["Id", "name"] });
  if (!sector) return [id];

  const name = String(sector.name || "").trim();
  let relatedNames = null;
  if (name === "DWS") {
    relatedNames = DWS_RELATED_SECTOR_NAMES;
  } else if (name === "Other Community Infrastructure") {
    relatedNames = OTHER_COMMUNITY_INFRA_RELATED_SECTOR_NAMES;
  }

  if (!relatedNames) return [sector.Id];

  const relatedIds = await findSectorIdsByNames(relatedNames);
  return [...new Set([sector.Id, ...relatedIds])];
};

const parseProjectCostFilter = (value) => {
  if (!hasFilterValue(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Project qualifies when every non-deleted, non-dropped unit has unitCost >= min.
 * A unit with null unitCost fails the threshold.
 * projectIdExpr is the SQL expression for projects.Id (e.g. `"projects"."Id"` or `p."Id"`).
 */
// Two forms of the same test (a project is excluded when any live unit fails the threshold):
//  - uncorrelated: NOT IN (…) — the inner query runs once and is hashed. Used by base stats,
//    which run with work_mem = 256MB: there the correlated form was re-run for every row of the
//    project × unit join (~77s over all approval years), so statewise-status-counts timed out (504).
//  - correlated (default): NOT EXISTS (…) — for queries at the default 4MB work_mem (UC scope),
//    where NOT IN cannot be hashed and would be far slower.
// projectId IS NOT NULL keeps NOT IN null-safe.
const buildAllUnitsMeetMinUnitCostSql = (projectIdExpr, minUnitCost, { uncorrelated = false } = {}) => {
  const escaped = db.sequelize.escape(minUnitCost);
  const failingUnit = `
      AND (pud_muc."isDeleted" IS NULL OR pud_muc."isDeleted" = 0 OR pud_muc."isDeleted" = '0')
      AND (pud_muc."droppedUnit" IS NULL OR pud_muc."droppedUnit" = 0)
      AND (
        pud_muc."unitCost" IS NULL
        OR CAST(pud_muc."unitCost" AS NUMERIC) < ${escaped}
      )`;
  if (uncorrelated) {
    return `${projectIdExpr} NOT IN (
    SELECT pud_muc."projectId"
    FROM "projectUnitDetails" pud_muc
    WHERE pud_muc."projectId" IS NOT NULL${failingUnit}
  )`;
  }
  return `NOT EXISTS (
    SELECT 1
    FROM "projectUnitDetails" pud_muc
    WHERE pud_muc."projectId" = ${projectIdExpr}${failingUnit}
  )`;
};

const buildCpoAssignedProjectIdsSql = (userFilter = "") => `WITH active_cpo_projects AS MATERIALIZED (
    SELECT cpo_assignment."projectId"
    FROM public.cpo_cno_project_assignments cpo_assignment
    JOIN public.users cpo_user ON cpo_user."Id" = cpo_assignment."userId"
    JOIN public.roles cpo_role ON cpo_role."Id" = cpo_user."roleId"
    JOIN public.projects cpo_project ON cpo_project."Id" = cpo_assignment."projectId"
    JOIN public.districts cpo_district
      ON cpo_district."Id" = cpo_project."districtId"
     AND cpo_district."stateId" = cpo_project."stateId"
     AND cpo_district."isCPO" = TRUE
    WHERE cpo_assignment."status" = 'ASSIGNED'
      AND cpo_assignment."isActive" = TRUE
      AND cpo_role."name" = 'CPO'
      AND COALESCE(cpo_user."isActive", FALSE) = TRUE
      AND COALESCE(cpo_user."isDeleted", 0) = 0
      AND COALESCE(cpo_project."isPmjvk", 0) = 1
      AND COALESCE(cpo_project."isDeleted", 0) = 0
      ${userFilter}
  )
  SELECT active_cpo_projects."projectId" AS "Id"
  FROM active_cpo_projects
  INTERSECT
  SELECT cpo_unit."projectId" AS "Id"
  FROM public."projectUnitDetails" cpo_unit
  WHERE COALESCE(cpo_unit."isNigrani", 0) = 1
    AND COALESCE(cpo_unit."isDeleted", 0) = 0
    AND COALESCE(cpo_unit."droppedUnit", 0) <= 0
    AND COALESCE(cpo_unit."noOfUnitsTobedropped", 0) <= 0`;

const CPO_ASSIGNED_PROJECT_IDS_SQL = buildCpoAssignedProjectIdsSql();
const CPO_PROJECT_IDS_CACHE_TTL_MS = 60000;
let cpoProjectIdsCache = { ids: [], expiresAt: 0 };
let cpoProjectIdsPending = null;
const cpoUserProjectIdsCache = new Map();
const cpoUserProjectIdsPending = new Map();

const getCpoAssignedProjectIds = async () => {
  if (Date.now() < cpoProjectIdsCache.expiresAt) {
    return cpoProjectIdsCache.ids;
  }
  if (cpoProjectIdsPending) return cpoProjectIdsPending;

  const pending = db.sequelize
    .query(CPO_ASSIGNED_PROJECT_IDS_SQL, {
      type: db.Sequelize.QueryTypes.SELECT,
    })
    .then((rows) => {
      const ids = rows.map((row) => row.Id).filter(Boolean);
      cpoProjectIdsCache = {
        ids,
        expiresAt: Date.now() + CPO_PROJECT_IDS_CACHE_TTL_MS,
      };
      return ids;
    })
    .finally(() => {
      if (cpoProjectIdsPending === pending) {
        cpoProjectIdsPending = null;
      }
    });

  cpoProjectIdsPending = pending;
  return pending;
};

const getCpoAssignedProjectIdsForUser = async (userId) => {
  const key = String(userId || "").trim();
  if (!key) return [];

  const cached = cpoUserProjectIdsCache.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.ids;

  const pending = cpoUserProjectIdsPending.get(key);
  if (pending) return pending;

  const request = db.sequelize
    .query(
      buildCpoAssignedProjectIdsSql(
        'AND cpo_user."Id" = :cpoUserId AND cpo_project."cgoId" IS NULL'
      ),
      {
      replacements: { cpoUserId: key },
      type: db.Sequelize.QueryTypes.SELECT,
      }
    )
    .then((rows) => {
      const ids = [...new Set(rows.map((row) => row.Id).filter(Boolean))];
      cpoUserProjectIdsCache.set(key, {
        ids,
        expiresAt: Date.now() + CPO_PROJECT_IDS_CACHE_TTL_MS,
      });
      return ids;
    })
    .finally(() => {
      if (cpoUserProjectIdsPending.get(key) === request) {
        cpoUserProjectIdsPending.delete(key);
      }
    });

  cpoUserProjectIdsPending.set(key, request);
  return request;
};

const buildCpoProjectIdListSql = (projectIds) => {
  if (!Array.isArray(projectIds)) return null;
  if (projectIds.length === 0) return "FALSE";
  return projectIds.map((id) => db.sequelize.escape(String(id))).join(", ");
};

const buildCpoAssignedProjectFilterSql = (
  projectIdExpr = '"projects"."Id"',
  projectIds
) => {
  const projectIdListSql = buildCpoProjectIdListSql(projectIds);
  return projectIdListSql === null
    ? `${projectIdExpr} IN (${CPO_ASSIGNED_PROJECT_IDS_SQL})`
    : projectIdListSql === "FALSE"
      ? "FALSE"
      : `${projectIdExpr} IN (${projectIdListSql})`;
};

const buildCpoAssignedDistrictFilterSql = (
  districtIdExpr = '"districts"."Id"',
  projectIds
) =>
  `${districtIdExpr} IN (
    SELECT DISTINCT cpo_project."districtId"
    FROM public.projects cpo_project
    WHERE ${buildCpoAssignedProjectFilterSql('cpo_project."Id"', projectIds)}
  )`;

const buildCpoAssignedStateFilterSql = (stateIdExpr = '"states"."Id"', projectIds) =>
  `${stateIdExpr} IN (
    SELECT DISTINCT cpo_project."stateId"
    FROM public.projects cpo_project
    WHERE ${buildCpoAssignedProjectFilterSql('cpo_project."Id"', projectIds)}
  )`;

const buildPmjvkOrmFilters = async (filters = {}, projectAlias = '"projects"') => {
  const { stateId, districtId, blockId, sectorId, year, yearUpTo, yearFrom } = filters;

  const projectWhere = {
    [db.Sequelize.Op.and]: [
      db.sequelize.literal(
        `(${projectAlias}."isDeleted" IS NULL OR ${projectAlias}."isDeleted" = '0')`
      )
    ]
  };

  if (stateId) {
    projectWhere.stateId = stateId;
  }
  if (districtId) {
    projectWhere.districtId = districtId;
  }
  if (blockId) {
    projectWhere.blockId = blockId;
  }
  if (sectorId) {
    const expandedSectorIds = await resolveExpandedSectorIds(sectorId);
    if (expandedSectorIds?.length === 1) {
      projectWhere.sectorId = expandedSectorIds[0];
    } else if (expandedSectorIds?.length > 1) {
      projectWhere.sectorId = { [Op.in]: expandedSectorIds };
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
      projectWhere.yearApproval = fy.Id;
    } else {
      projectWhere.yearApproval = year;
    }
  } else {
    const yearConds = [];
    if (yearFrom) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.gte]: yearFrom } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearUpTo) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.lte]: yearUpTo } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearConds.length > 0) {
      if (yearConds.length === 1) {
        Object.assign(projectWhere, yearConds[0]);
      } else {
        projectWhere[db.Sequelize.Op.and] = yearConds;
      }
    }
  }

  // Applied as-is on projectFinancialDetails.totalProjectCost (no unit conversion).
  // Nigrani callers strip minCost/maxCost/minUnitCost before invoking this helper.
  const resolvedMinCost = parseProjectCostFilter(filters.minCost);
  const resolvedMaxCost = parseProjectCostFilter(filters.maxCost);
  const resolvedMinUnitCost = parseProjectCostFilter(filters.minUnitCost);
  const costConds = [];
  if (resolvedMinCost !== null) {
    costConds.push(
      db.sequelize.literal(
        `CAST("financialDetails"."totalProjectCost" AS NUMERIC) >= ${db.sequelize.escape(resolvedMinCost)}`
      )
    );
  }
  if (resolvedMaxCost !== null) {
    costConds.push(
      db.sequelize.literal(
        `CAST("financialDetails"."totalProjectCost" AS NUMERIC) <= ${db.sequelize.escape(resolvedMaxCost)}`
      )
    );
  }
  if (resolvedMinUnitCost !== null) {
    costConds.push(
      db.sequelize.literal(
        buildAllUnitsMeetMinUnitCostSql(`${projectAlias}."Id"`, resolvedMinUnitCost, { uncorrelated: true })
      )
    );
  }
  // excludeUtProjects=true: leave out projects of the UTs in UT_STATE_NAMES.
  if (shouldExcludeUtProjects(filters)) {
    costConds.push(db.sequelize.literal(buildExcludeUtProjectsSql(`${projectAlias}."stateId"`)));
  }
  if (costConds.length) {
    const existingAnd = projectWhere[db.Sequelize.Op.and];
    if (Array.isArray(existingAnd)) {
      existingAnd.push(...costConds);
    } else if (existingAnd) {
      projectWhere[db.Sequelize.Op.and] = [existingAnd, ...costConds];
    } else {
      projectWhere[db.Sequelize.Op.and] = costConds;
    }
  }

  // Query flag: keep only non-CGO projects (projects.cgoId IS NULL).
  // Separate from the state-dashboard organization-based CGO skip.
  if (parseTruthyQueryFlag(filters.excludeCgoProjects)) {
    projectWhere.cgoId = null;
  }

  const focusAreaCondition = buildPmjvkFocusAreaCondition(
    projectAlias,
    filters.focusPrograms
  );
  if (focusAreaCondition) {
    const existingAnd = projectWhere[db.Sequelize.Op.and];
    projectWhere[db.Sequelize.Op.and] = [
      ...(Array.isArray(existingAnd) ? existingAnd : existingAnd ? [existingAnd] : []),
      db.sequelize.literal(focusAreaCondition),
    ];
  }

  if (filters.isCPO === true) {
    const cpoProjectIds = Array.isArray(filters.cpoProjectIds)
      ? filters.cpoProjectIds
      : await getCpoAssignedProjectIds();
    projectWhere.Id = { [Op.in]: cpoProjectIds };
  }

  return projectWhere;
};

/**
 * Nigrani-only: keep projects whose approval FY startYear is within
 * [minApprovalYear, maxApprovalYear] (inclusive) when either bound is set.
 * Intersects with any existing yearApproval condition from buildPmjvkOrmFilters.
 */
const applyNigraniApprovalYearRangeFilter = async (projectWhere = {}, filters = {}) => {
  const minYear = hasFilterValue(filters.minApprovalYear)
    ? parseInt(filters.minApprovalYear, 10)
    : NaN;
  const maxYear = hasFilterValue(filters.maxApprovalYear)
    ? parseInt(filters.maxApprovalYear, 10)
    : NaN;
  const hasMin = Number.isFinite(minYear);
  const hasMax = Number.isFinite(maxYear);
  if (!hasMin && !hasMax) return projectWhere;

  // Do not use Object.keys() on Sequelize Op.* maps — Op.gte/lte are Symbols.
  const startYearWhere = {};
  if (hasMin) startYearWhere[db.Sequelize.Op.gte] = minYear;
  if (hasMax) startYearWhere[db.Sequelize.Op.lte] = maxYear;

  const fyears = await db.financialYears.findAll({
    where: { startYear: startYearWhere },
    attributes: ["Id"],
    raw: true,
  });
  const ids = fyears.map((f) => f.Id);

  const andParts = [];
  const existingAnd = projectWhere[db.Sequelize.Op.and];
  if (existingAnd) {
    andParts.push(...(Array.isArray(existingAnd) ? existingAnd : [existingAnd]));
    delete projectWhere[db.Sequelize.Op.and];
  }
  if (projectWhere.yearApproval !== undefined) {
    andParts.push({ yearApproval: projectWhere.yearApproval });
    delete projectWhere.yearApproval;
  }

  if (ids.length === 0) {
    andParts.push(db.sequelize.literal("1 = 0"));
  } else {
    andParts.push({
      yearApproval: { [db.Sequelize.Op.in]: ids },
    });
  }

  projectWhere[db.Sequelize.Op.and] = andParts;
  return projectWhere;
};

/** Alias kept for older imports; also applies maxApprovalYear when present. */
const applyNigraniMinApprovalYearFilter = applyNigraniApprovalYearRangeFilter;

const getApprovedRefStatusInclude = () => ({
  model: db.refStatuses,
  as: "refStatus",
  attributes: [],
  required: true,
  where: { name: "APPROVED" },
});

const addLegacyYearFilter = (filters, isMsdp) => {
  if (isMsdp === true) return { ...filters, yearUpTo: "2017-18", yearFrom: undefined };
  if (isMsdp === false) return { ...filters, yearFrom: "2018-19", yearUpTo: undefined };
  return filters; // "all" — no year filter
};

/*
 * Nigrani unit rules (isNigrani=true dashboards, units list and export). `alias` is the SQL
 * alias of the projectUnitDetails row, e.g. `"unitDetails"` or `"projectUnitDetails"`.
 *  - Nigrani unit: isNigrani = 1 OR the unit has a Bhuvan photo (attachment PHOTO1/PHOTO2).
 *  - Geotagged:    isGeotagged = 1 OR the unit has a Bhuvan photo.
 *  - Status:       nigraniCurrentStatus when set; otherwise the unit's PMJVK counts
 *                  (Completed/CompletedNotFunctional/Functional → completed, WIP → wip,
 *                  Not Started → notStarted). Bhuvan-only units mostly have no Nigrani status.
 */
// Two forms of the Bhuvan photo test:
//  - "unitDetails" (Nigrani base stats, run with work_mem = 128MB): IN (…) over the photo
//    units, computed once and hashed. The test appears in ~10 aggregates per row, and as a
//    correlated EXISTS it was re-run for each one (~27s for the India-wide dashboard).
//  - any other alias (units list / export at the default 4MB work_mem): correlated EXISTS on
//    the attachments_entity_idx index, since an unhashed IN would be far slower there.
const nigraniBhuvanPhotoSql = (alias) => {
  if (alias === `"unitDetails"`) {
    return `${alias}."Id" IN (
  SELECT __bhv."entityId" FROM attachments __bhv
  WHERE __bhv."attachmentType" IN ('PHOTO1', 'PHOTO2') AND __bhv."entityId" IS NOT NULL
)`;
  }
  return `EXISTS (
  SELECT 1 FROM attachments __bhv
  WHERE __bhv."entityId" = ${alias}."Id"
    AND __bhv."attachmentType" IN ('PHOTO1', 'PHOTO2')
)`;
};

const nigraniUnitSql = (alias) =>
  `(COALESCE(${alias}."isNigrani", 0) = 1 OR ${nigraniBhuvanPhotoSql(alias)})`;

const nigraniGeotaggedSql = (alias) =>
  `(COALESCE(${alias}."isGeotagged", 0) = 1 OR ${nigraniBhuvanPhotoSql(alias)})`;

/**
 * Effective Nigrani status: 'completed' | 'wip' | 'notStarted' | 'new' | '' (none).
 * 1. nigraniCurrentStatus when set and not 'new' (Nigrani has reported on the unit).
 * 2. Otherwise the unit's PMJVK counts: Completed/CNF/Functional > 0 → completed,
 *    WIP > 0 → wip, Not Started > 0 → notStarted.
 * 3. Otherwise 'new' when nigraniCurrentStatus is 'new', else '' (no status).
 * 'new' only means Nigrani has not reported yet, so until it does the unit keeps its
 * original PMJVK status; once Nigrani updates nigraniCurrentStatus, that takes priority.
 */
const nigraniEffectiveStatusSql = (alias) => `(CASE
  WHEN TRIM(COALESCE(${alias}."nigraniCurrentStatus", '')) <> ''
   AND LOWER(TRIM(${alias}."nigraniCurrentStatus")) <> 'new' THEN TRIM(${alias}."nigraniCurrentStatus")
  WHEN COALESCE(${alias}."noOfUnitsCompleted", 0) + COALESCE(${alias}."noOfUnitsCompletedNotFunctional", 0) + COALESCE(${alias}."noOfUnitsFunctional", 0) > 0 THEN 'completed'
  WHEN COALESCE(${alias}."noOfUnitsWorkInProgress", 0) > 0 THEN 'wip'
  WHEN COALESCE(${alias}."noOfUnitsNotStarted", 0) > 0 THEN 'notStarted'
  WHEN LOWER(TRIM(COALESCE(${alias}."nigraniCurrentStatus", ''))) = 'new' THEN 'new'
  ELSE ''
END)`;

/** JS twin of nigraniEffectiveStatusSql for a loaded unit row. */
const resolveNigraniEffectiveStatus = (unit = {}) => {
  const raw = String(unit.nigraniCurrentStatus || "").trim();
  const isNew = raw.toLowerCase() === "new";
  if (raw && !isNew) return raw;
  if (
    Number(unit.noOfUnitsCompleted || 0) +
      Number(unit.noOfUnitsCompletedNotFunctional || 0) +
      Number(unit.noOfUnitsFunctional || 0) > 0
  ) return "completed";
  if (Number(unit.noOfUnitsWorkInProgress || 0) > 0) return "wip";
  if (Number(unit.noOfUnitsNotStarted || 0) > 0) return "notStarted";
  return isNew ? "new" : "";
};

/** SQL fragment: the unit is a Nigrani unit (see rules above). */
const NIGRANI_SOURCED_UNIT_SQL = nigraniUnitSql(`"unitDetails"`);

/** Geotagged <=> isGeotagged = 1 or a Bhuvan photo (not lat/lng). */
const buildNigraniGeotaggedUnitSql = (activeUnitSql) =>
  `${activeUnitSql} AND ${nigraniGeotaggedSql(`"unitDetails"`)}`;

const buildNigraniNonGeotaggedUnitSql = (activeUnitSql) =>
  `${activeUnitSql} AND NOT ${nigraniGeotaggedSql(`"unitDetails"`)}`;

/* Units list / export (root model projectUnitDetails) */
const nigraniSourcedUnitWhere = () => db.sequelize.literal(nigraniUnitSql(`"projectUnitDetails"`));

const nigraniGeotaggedUnitWhere = () =>
  db.sequelize.literal(
    `${nigraniUnitSql(`"projectUnitDetails"`)} AND ${nigraniGeotaggedSql(`"projectUnitDetails"`)}`
  );

const nigraniNonGeotaggedUnitWhere = () =>
  db.sequelize.literal(
    `${nigraniUnitSql(`"projectUnitDetails"`)} AND NOT ${nigraniGeotaggedSql(`"projectUnitDetails"`)}`
  );

const buildUnitDetailsInclude = (filters = {}) => {
  const hasOrg = hasFilterValue(filters.organization);
  const hasFocusPrograms = normalizeFocusPrograms(filters.focusPrograms).length > 0;
  const whereConditions = [
    db.sequelize.literal(
      `("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = '0')`
    ),
  ];
  if (hasOrg) {
    whereConditions.push({ organization: String(filters.organization).trim() });
  }
  if (hasFocusPrograms) {
    whereConditions.push(
      db.sequelize.literal(
        buildPmjvkFocusAreaCondition('"unitDetails"', filters.focusPrograms, false)
      )
    );
  }
  return {
    model: db.projectUnitDetails,
    as: "unitDetails",
    attributes: [],
    required: hasOrg || hasFocusPrograms,
    where:
      whereConditions.length === 1
        ? whereConditions[0]
        : { [db.Sequelize.Op.and]: whereConditions },
  };
};

/** Unit join for isNigrani=true dashboards: Nigrani units (isNigrani = 1 or a Bhuvan photo), no other eligibility rules. */
const buildNigraniUnitDetailsInclude = (filters = {}) => {
  const whereConditions = [
    db.sequelize.literal(
      `("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = '0')`
    ),
    db.sequelize.literal(NIGRANI_SOURCED_UNIT_SQL),
    db.sequelize.literal(`COALESCE("unitDetails"."droppedUnit", 0) = 0`),
  ];
  // Nigrani units can differ from project geography — filter on unit rows.
  if (hasFilterValue(filters.districtId)) {
    whereConditions.push({ districtId: String(filters.districtId).trim() });
  }
  if (hasFilterValue(filters.blockId)) {
    whereConditions.push({ blockId: String(filters.blockId).trim() });
  }
  if (hasFilterValue(filters.organization)) {
    whereConditions.push({ organization: String(filters.organization).trim() });
  }
  return {
    model: db.projectUnitDetails,
    as: "unitDetails",
    attributes: [],
    required: true,
    where: { [db.Sequelize.Op.and]: whereConditions },
  };
};

const buildPmjvkProjectExclusionHaving = (filters = {}) => {
  const isPmjvkMode =
    !hasFilterValue(filters.isMsdp) || parseIsMsdp(filters.isMsdp) === false;

  if (hasFilterValue(filters.organization) || isPmjvkMode) {
    return db.Sequelize.literal(`
      (
        "projects"."projectName" IS NOT NULL
        AND TRIM("projects"."projectName") <> ''
      )
    `);
  }

  return db.Sequelize.literal(`
    (
      "projects"."projectName" IS NOT NULL
      AND TRIM("projects"."projectName") <> ''
      AND
      (
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" > 2017)
          AND (
             "pqProjectType"."name" <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
          )
        )
        OR
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" <= 2017)
          AND (
             "pqProjectType"."name" NOT IN (
              'IAY',
              'AWC',
              'HandPump',
              'Drinking Water',
              'Sanitation Projects',
              'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
              'SMART Classroom/ Computer Lab/ Teaching Aid in school'
            )
          )
          AND MIN(CAST("unitDetails"."unitCost" AS NUMERIC)) > 20
        )
      )
    )
  `);
};

/** Read organization from a Nigrani base-stats row (project × organization aggregate). */
const readNigraniProjectOrganization = (projectRow = {}) =>
  projectRow.organization ?? projectRow["unitDetails.organization"] ?? null;

/** State-executed units: organization is null/blank or "state" (any case). */
const isNigraniStateOrganization = (organization) => {
  if (organization === undefined || organization === null) return true;
  const v = String(organization).trim();
  if (v === "") return true;
  return v.toLowerCase() === "state";
};

/**
 * A state's figures cover its state-executed units only: with a stateId and no organization
 * filter, CGO units in that state are left out. India-wide, or when an organization is asked
 * for, CGO units count. Same rule as the PMJVK dashboards' excludeCgoProjects.
 */
const shouldExcludeNigraniCgo = (filters = {}) =>
  hasFilterValue(filters.stateId) && !hasFilterValue(filters.organization);

/**
 * After filters are applied, split rows into state-executed vs CGO buckets.
 * cgoProjects is empty when the filters exclude CGO units (see shouldExcludeNigraniCgo).
 */
const splitNigraniProjectsByOrganization = (projects = [], filters = {}) => {
  const stateProjects = [];
  const cgoProjects = [];
  for (const p of projects) {
    if (isNigraniStateOrganization(readNigraniProjectOrganization(p))) {
      stateProjects.push(p);
    } else {
      cgoProjects.push(p);
    }
  }
  return {
    stateProjects,
    cgoProjects: shouldExcludeNigraniCgo(filters) ? [] : cgoProjects,
  };
};

/** Project-level money fields repeat on every org row when grouping by organization — prorate. */
const buildNigraniProjectUnitTotals = (projects = []) => {
  const totals = new Map();
  for (const p of projects) {
    const id = p.Id;
    if (id == null) continue;
    totals.set(id, (totals.get(id) || 0) + parseInt(p.totalNigraniUnits || 0, 10));
  }
  return totals;
};

const getNigraniFinancialScale = (p, projectUnitTotals) => {
  const nigUnits = parseInt(p.totalNigraniUnits || 0, 10);
  if (!projectUnitTotals) return 1;
  const projectTotal = projectUnitTotals.get(p.Id) || 0;
  if (nigUnits <= 0 || projectTotal <= 0) return 0;
  return div(nigUnits, projectTotal);
};

/**
 * cgoCentralRelease rows (by msdp_fund_allocation_id) left out of Central Share Released,
 * matching the legacy portal. 294–298 used to be listed too: they were duplicate entries of
 * the 2026-27 releases 286–291 (sanction 13/49/2021-MsDP-MoMA, 05/06/2026). The 19/10/2026
 * migration no longer has 286–291, so 294–298 are now the only copy and must be counted
 * (excluding them under-counted Central Share Released by ₹100.50 Cr).
 */
const EXCLUDED_CGO_ALLOCATION_IDS = [236];

// A project is state-executed when its units' organization is unset or "state" (any case
// variant); otherwise it is CGO-executed. Written as an uncorrelated NOT IN over one grouped
// scan of projectUnitDetails: the correlated form (SELECT MAX(u.organization) ... WHERE
// u."projectId" = p."Id") ran once per joined unit row and took minutes on production.
// Expects the projects table aliased as p.
const STATE_EXECUTED_PROJECT_SQL = `p."Id" NOT IN (
  SELECT u."projectId"
  FROM public."projectUnitDetails" u
  WHERE u."projectId" IS NOT NULL
    AND (u."isDeleted" IS NULL OR u."isDeleted" = '0')
  GROUP BY u."projectId"
  HAVING MAX(u.organization) NOT IN ('state', 'State', 'STATE')
)`;

// Projects whose units' organization is :organization (same MAX rule as above).
const PROJECT_OF_ORGANIZATION_SQL = `p."Id" IN (
  SELECT u."projectId"
  FROM public."projectUnitDetails" u
  WHERE u."projectId" IS NOT NULL
    AND (u."isDeleted" IS NULL OR u."isDeleted" = '0')
  GROUP BY u."projectId"
  HAVING MAX(u.organization) = :organization
)`;

module.exports = {
  EXCLUDED_CGO_ALLOCATION_IDS,
  STATE_EXECUTED_PROJECT_SQL,
  PROJECT_OF_ORGANIZATION_SQL,
  CPO_ASSIGNED_PROJECT_IDS_SQL,
  getCpoAssignedProjectIds,
  getCpoAssignedProjectIdsForUser,
  buildCpoAssignedProjectFilterSql,
  buildCpoAssignedDistrictFilterSql,
  buildCpoAssignedStateFilterSql,
  hasFilterValue,
  normalizeFocusPrograms,
  buildPmjvkFocusAreaCondition,
  buildPmjvkFocusAreaStateIdsSql,
  parseIsMsdp,
  parseIsNigrani,
  parseTruthyQueryFlag,
  UT_STATE_NAMES,
  shouldExcludeUtProjects,
  shouldExcludeToBeDroppedUnits,
  applyCpoPmjvkExclusions,
  buildExcludeUtProjectsSql,
  buildNotToBeDroppedUnitSql,
  parseProjectCostFilter,
  buildAllUnitsMeetMinUnitCostSql,
  buildPmjvkOrmFilters,
  resolveExpandedSectorIds,
  applyNigraniApprovalYearRangeFilter,
  applyNigraniMinApprovalYearFilter,
  addLegacyYearFilter,
  getApprovedRefStatusInclude,
  buildUnitDetailsInclude,
  buildNigraniUnitDetailsInclude,
  buildPmjvkProjectExclusionHaving,
  NIGRANI_SOURCED_UNIT_SQL,
  buildNigraniGeotaggedUnitSql,
  buildNigraniNonGeotaggedUnitSql,
  nigraniSourcedUnitWhere,
  nigraniGeotaggedUnitWhere,
  nigraniNonGeotaggedUnitWhere,
  nigraniBhuvanPhotoSql,
  nigraniUnitSql,
  nigraniGeotaggedSql,
  nigraniEffectiveStatusSql,
  resolveNigraniEffectiveStatus,
  readNigraniProjectOrganization,
  isNigraniStateOrganization,
  splitNigraniProjectsByOrganization,
  shouldExcludeNigraniCgo,
  buildNigraniProjectUnitTotals,
  getNigraniFinancialScale,
};

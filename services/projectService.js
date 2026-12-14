const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");
const { genrateUUI } = require("../utils/generateUniqueId");
const redisService = require("../utils/redisService");
const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
const { generateProjectListByRoleExport } = require("../utils/projectListByRoleExport");
const { generateUnitsListByRoleExport } = require("../utils/unitsListByRoleExport");
const { formatExportDateTime } = require("../utils/exportFormat");
const { UNION_TERRITORY_STATE_NAMES } = require("../utils/stateConstants");
const { getQprUnitStatusCounters } = require("../utils/qprPhysicalStatus");
const { getProjectPhysicalStatus } = require("../utils/projectPhysicalStatus");
const { getProjectUnitCounterStatus } = require("../utils/projectUnitStatus");
const { buildCpoAssignedProjectFilterSql } = require("./dashboard/filterUtils");

const invalidateProjectCache = invalidateProjectCaches;

const userService = require("./userService");
const { Op } = db.Sequelize;
const {
  D,
  toNumber,
  toNumberOrNull,
  add,
  sub,
  mul,
  div,
  max,
  min,
  gt,
  gte,
  lt,
  rupeesToLakhs,
  lakhsToRupees,
  toFixedNumber,
  toTruncatedNumber,
  sqlNumeric,
  sqlRupeesToLakhs,
  SQL_REMAINING_CENTRAL_UC,
  LAKHS_TO_RUPEES,
} = require("../utils/decimalMath");
const {
  NIGRANI_PHOTO_MAX_AGE_MONTHS,
  NIGRANI_ATTACHMENT_ENTITY_TYPES,
  monthsAgo,
  emptyValidationStatus,
  accumulateUnitValidation,
  buildNigraniValidationDetails,
} = require("../utils/nigraniMediaGate");

/* Bill amount = approved pmjvk_bills (by projects.Id) plus approved SPARSH
   bills (by projects.projectUniqueId). Both columns are rupees; the summary
   fields are lakhs. Utilized stays certificate UC plus this bill amount. */
const fetchUcAggregatesForProjects = async (projectRows) => {
  const internalIds = [...new Set(projectRows.map((p) => p.Id).filter(Boolean))];
  const projectUniqueIds = [...new Set(projectRows.map((p) => p.projectUniqueId).filter(Boolean))];

  const [pmjvkBillRows, sparshRows] = await Promise.all([
    internalIds.length
      ? db.sequelize.query(
          `SELECT b.project_id AS "projectId",
                  COALESCE(SUM(CAST(b.bill_central_share AS NUMERIC)), 0) AS sum,
                  COALESCE(SUM(CAST(b.bill_state_share AS NUMERIC)), 0) AS "sumState"
           FROM pmjvk_bills b
           WHERE b.status::text = '3'
             AND (b.is_deleted IS NULL OR b.is_deleted = 0)
             AND b.project_id IN (:ids)
           GROUP BY b.project_id`,
          { replacements: { ids: internalIds }, type: db.Sequelize.QueryTypes.SELECT }
        )
      : [],
    projectUniqueIds.length
      ? db.sequelize.query(
          `SELECT pf."projectId" AS "projectId",
                  COALESCE(SUM(CAST(pf."centerShareBill" AS NUMERIC)), 0) AS sum,
                  COALESCE(SUM(CAST(pf."stateShareBill" AS NUMERIC)), 0) AS "sumState"
           FROM pmjvkfms."fmsSparshBill" pf
           WHERE pf.status = 3
             AND pf."oldApprovedStatus" IS DISTINCT FROM 3
             AND pf."projectId" IN (:ids)
           GROUP BY pf."projectId"`,
          { replacements: { ids: projectUniqueIds }, type: db.Sequelize.QueryTypes.SELECT }
        )
      : [],
  ]);

  const pmjvkBillMap = new Map(pmjvkBillRows.map((row) => [row.projectId, row]));
  const sparshMap = new Map(sparshRows.map((row) => [row.projectId, row]));

  const aggregatesById = new Map();
  for (const p of projectRows) {
    const pmjvkBill = pmjvkBillMap.get(p.Id);
    const sparsh = sparshMap.get(p.projectUniqueId);
    const cachedCentralLakh = D(p.financialDetails?.totalCentralUcReceived);
    const cachedStateLakh = D(p.financialDetails?.totalStateUcReceived);

    aggregatesById.set(p.Id, {
      certLakh: cachedCentralLakh,
      certStateLakh: cachedStateLakh,
      billsLakh: rupeesToLakhs(pmjvkBill?.sum),
      billsStateLakh: rupeesToLakhs(pmjvkBill?.sumState),
      pfmsLakh: rupeesToLakhs(sparsh?.sum),
      pfmsStateLakh: rupeesToLakhs(sparsh?.sumState),
      cachedCentralLakh,
      cachedStateLakh,
    });
  }
  return aggregatesById;
};

// financialDetails UC + pmjvk_bills + SPARSH bills (lakhs), same components as
// buildUcShareSummaryFromProject → totalUtilizedAgainstCenter/State.
// `alias` is the SQL alias of the projects row ("projects" on list-by-role,
// "project" when that model is included from units-list-by-role).
const sqlTotalUtilizedAgainstCenter = (alias) => `
  COALESCE((
      SELECT CAST(fd."totalCentralUcReceived" AS NUMERIC)
      FROM "projectFinancialDetails" fd
      WHERE fd."projectId" = "${alias}"."Id"
      LIMIT 1
    ), 0)
  + COALESCE((
      SELECT SUM(CAST(b.bill_central_share AS NUMERIC)) / 100000
      FROM pmjvk_bills b
      WHERE b.status::text = '3'
        AND (b.is_deleted IS NULL OR b.is_deleted = 0)
        AND b.project_id = "${alias}"."Id"
    ), 0)
  + COALESCE((
      SELECT SUM(CAST(pf."centerShareBill" AS NUMERIC)) / 100000
      FROM pmjvkfms."fmsSparshBill" pf
      WHERE pf.status = 3
        AND pf."oldApprovedStatus" IS DISTINCT FROM 3
        AND pf."projectId" = "${alias}"."projectUniqueId"
    ), 0)
`;

const sqlTotalUtilizedAgainstState = (alias) => `
  COALESCE((
      SELECT CAST(fd."totalStateUcReceived" AS NUMERIC)
      FROM "projectFinancialDetails" fd
      WHERE fd."projectId" = "${alias}"."Id"
      LIMIT 1
    ), 0)
  + COALESCE((
      SELECT SUM(CAST(b.bill_state_share AS NUMERIC)) / 100000
      FROM pmjvk_bills b
      WHERE b.status::text = '3'
        AND (b.is_deleted IS NULL OR b.is_deleted = 0)
        AND b.project_id = "${alias}"."Id"
    ), 0)
  + COALESCE((
      SELECT SUM(CAST(pf."stateShareBill" AS NUMERIC)) / 100000
      FROM pmjvkfms."fmsSparshBill" pf
      WHERE pf.status = 3
        AND pf."oldApprovedStatus" IS DISTINCT FROM 3
        AND pf."projectId" = "${alias}"."projectUniqueId"
    ), 0)
`;

const sqlProjectCentralSupport = (alias) => `
  CAST(COALESCE((
    SELECT fd."centralSupport"
    FROM "projectFinancialDetails" fd
    WHERE fd."projectId" = "${alias}"."Id"
    LIMIT 1
  ), 0) AS NUMERIC)
`;

const sqlProjectStateSupport = (alias) => `
  CAST(COALESCE((
    SELECT fd."stateSupport"
    FROM "projectFinancialDetails" fd
    WHERE fd."projectId" = "${alias}"."Id"
    LIMIT 1
  ), 0) AS NUMERIC)
`;

const SQL_TOTAL_UTILIZED_AGAINST_CENTER = sqlTotalUtilizedAgainstCenter("projects");
const SQL_TOTAL_UTILIZED_AGAINST_STATE = sqlTotalUtilizedAgainstState("projects");
const SQL_LIST_BY_ROLE_PROJECT_CENTRAL_SUPPORT = sqlProjectCentralSupport("projects");
const SQL_LIST_BY_ROLE_PROJECT_STATE_SUPPORT = sqlProjectStateSupport("projects");

// share > utilized, or the complement. Same totalUtilizedAgainst* as list-by-role.
const ucShareComparedWithUtilizedSql = (alias, side, pending) => {
  const support = side === "state"
    ? sqlProjectStateSupport(alias)
    : sqlProjectCentralSupport(alias);
  const utilized = side === "state"
    ? sqlTotalUtilizedAgainstState(alias)
    : sqlTotalUtilizedAgainstCenter(alias);
  const operator = pending ? ">" : "<=";
  return `(${support} ${operator} (${utilized}))`;
};

// centralUcPending / stateUcPending: share > totalUtilizedAgainst* (lakhs).
const LIST_BY_ROLE_CENTRAL_UC_PENDING_SQL = `(
  ${SQL_LIST_BY_ROLE_PROJECT_CENTRAL_SUPPORT} > (${SQL_TOTAL_UTILIZED_AGAINST_CENTER})
)`;

const LIST_BY_ROLE_CENTRAL_UC_NOT_PENDING_SQL = `(
  ${SQL_LIST_BY_ROLE_PROJECT_CENTRAL_SUPPORT} <= (${SQL_TOTAL_UTILIZED_AGAINST_CENTER})
)`;

const LIST_BY_ROLE_STATE_UC_PENDING_SQL = `(
  ${SQL_LIST_BY_ROLE_PROJECT_STATE_SUPPORT} > (${SQL_TOTAL_UTILIZED_AGAINST_STATE})
)`;

const LIST_BY_ROLE_STATE_UC_NOT_PENDING_SQL = `(
  ${SQL_LIST_BY_ROLE_PROJECT_STATE_SUPPORT} <= (${SQL_TOTAL_UTILIZED_AGAINST_STATE})
)`;

// postSnaPage: centralSupport > totalUtilizedAgainstCenter (lakhs).
// Correlated per candidate project so Postgres can use indexes instead of
// aggregating every bill row in an IN-subquery.
const POST_SNA_HAS_REMAINING_CENTRAL_UC_SQL = `
  ${SQL_LIST_BY_ROLE_PROJECT_CENTRAL_SUPPORT}
  > (${SQL_TOTAL_UTILIZED_AGAINST_CENTER})
`;

// Accessors operating on the per-project aggregate object produced by
// fetchUcAggregatesForProjects (agg = { certLakh, certStateLakh, billsLakh,
// billsStateLakh, pfmsLakh, pfmsStateLakh }).
const getUcReceivedLakhFromAgg = (agg = {}) =>
  max(add(agg.certLakh, agg.billsLakh, agg.pfmsLakh), agg.cachedCentralLakh);
const getStateUcReceivedLakhFromAgg = (agg = {}) =>
  max(add(agg.certStateLakh, agg.billsStateLakh, agg.pfmsStateLakh), agg.cachedStateLakh);
const getCertUcLakhFromAgg = (agg = {}) => D(agg.certLakh);
const getCertStateUcLakhFromAgg = (agg = {}) => D(agg.certStateLakh);
const getBillAmountAgainstCenterLakhFromAgg = (agg = {}) => add(agg.billsLakh, agg.pfmsLakh);
const getBillAmountAgainstStateLakhFromAgg = (agg = {}) => add(agg.billsStateLakh, agg.pfmsStateLakh);

const buildUcShareSummaryFromProject = (project, agg) => {
  const fin = project.financialDetails;
  if (!fin) {
    return {
      totalShareAgainstCenter: 0,
      totalUtilizedAgainstCenter: 0,
      totalUcRemainingAgainstCenter: 0,
      totalShareAgainstState: 0,
      totalUtilizedAgainstState: 0,
      totalUcRemainingAgainstState: 0,
      totalUcAgainstCenter: 0,
      totalUcAgainstState: 0,
      totalBillAmountAgainstCenter: 0,
      totalBillAmountAgainstState: 0,
    };
  }

  const centralSupport = D(fin.centralSupport);
  const stateSupport = D(fin.stateSupport);
  const totalUcAgainstCenter = getCertUcLakhFromAgg(agg);
  const totalUcAgainstState = getCertStateUcLakhFromAgg(agg);
  const totalBillAmountAgainstCenter = getBillAmountAgainstCenterLakhFromAgg(agg);
  const totalBillAmountAgainstState = getBillAmountAgainstStateLakhFromAgg(agg);
  const ucReceived = add(totalUcAgainstCenter, totalBillAmountAgainstCenter);
  const stateUcReceived = add(totalUcAgainstState, totalBillAmountAgainstState);

  return {
    totalShareAgainstCenter: toNumber(centralSupport),
    totalUtilizedAgainstCenter: toNumber(ucReceived),
    totalUcRemainingAgainstCenter: toNumber(max(0, sub(centralSupport, ucReceived))),
    totalShareAgainstState: toNumber(stateSupport),
    totalUtilizedAgainstState: toNumber(stateUcReceived),
    totalUcRemainingAgainstState: toNumber(max(0, sub(stateSupport, stateUcReceived))),
    totalUcAgainstCenter: toNumber(totalUcAgainstCenter),
    totalUcAgainstState: toNumber(totalUcAgainstState),
    totalBillAmountAgainstCenter: toNumber(totalBillAmountAgainstCenter),
    totalBillAmountAgainstState: toNumber(totalBillAmountAgainstState),
  };
};

const getUcShareSummariesByProjectId = async (projectIds = []) => {
  const ids = [...new Set((projectIds || []).filter(Boolean))];
  const summaryById = new Map();
  if (!ids.length) return summaryById;

  const rows = await db.projects.findAll({
    attributes: ["Id", "nUnits", "projectUniqueId"],
    include: [
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: ["centralSupport", "stateSupport", "totalCentralUcReceived", "totalStateUcReceived"],
        required: false,
      },
    ],
    where: { Id: { [Op.in]: ids } },
  });

  const aggregatesById = await fetchUcAggregatesForProjects(rows);

  // Summed in the database, one row per project: loading every unit row to add them up here
  // meant ~400k objects for a full export and ran the backend out of memory.
  const droppedRows = await db.projectUnitDetails.findAll({
    attributes: [
      "projectId",
      [db.sequelize.fn("SUM", db.sequelize.fn("COALESCE", db.sequelize.col("droppedUnit"), 0)), "droppedUnits"],
    ],
    where: {
      projectId: { [Op.in]: ids },
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    group: ["projectId"],
    raw: true,
  });

  const droppedByProjectId = new Map();
  for (const row of droppedRows) {
    droppedByProjectId.set(row.projectId, Number(row.droppedUnits) || 0);
  }

  for (const project of rows) {
    const nUnits = Number(project.nUnits) || 0;
    const droppedUnits = droppedByProjectId.get(project.Id) || 0;
    //console.log("EFFECTIVE UNITS CALC:", { projectId: project.Id, nUnits, droppedUnits, result: nUnits - droppedUnits });
    summaryById.set(project.Id, {
      ...buildUcShareSummaryFromProject(project, aggregatesById.get(project.Id)),
      effectiveUnits: Math.max(0, nUnits - droppedUnits),
    });
}

  return summaryById;
};

const decryptOfficerUserForResponse = async (officer) => {
  if (!officer) return null;

  const decrypted = { ...officer };

  decrypted.firstName = await userService.decryptFieldIfEncrypted(
    decrypted.firstName
  );
  decrypted.lastName = await userService.decryptFieldIfEncrypted(
    decrypted.lastName
  );
  decrypted.name = await userService.decryptFieldIfEncrypted(decrypted.name);
  decrypted.email = await userService.decryptFieldIfEncrypted(decrypted.email);
  decrypted.phoneNumber = await userService.decryptFieldIfEncrypted(
    decrypted.phoneNumber
  );
  decrypted.username = await userService.decryptFieldIfEncrypted(
    decrypted.username
  );
  decrypted.alternateEmailId = await userService.decryptFieldIfEncrypted(
    decrypted.alternateEmailId
  );
  decrypted.designation = await userService.decryptFieldIfEncrypted(
    decrypted.designation
  );

  if (decrypted.role) {
    decrypted.role = {
      ...decrypted.role,
      name: await userService.decryptFieldIfEncrypted(decrypted.role.name),
      label: await userService.decryptFieldIfEncrypted(decrypted.role.label),
      description: await userService.decryptFieldIfEncrypted(
        decrypted.role.description
      ),
    };
  }

  return decrypted;
};


const ROLE_PROJECT_VISIBILITY = {
  "Ministry Admin": ["State Agency", "District Agency", "Implementing Agency", "CGO( Central Government Organization)"],
  "State Agency": ["District Agency", "District", "IA", "State Agency"],
  "District Agency": ["District Agency"],
  "Implementing Agency": ["Implementing Agency"],
  "Line Ministry": ["State Agency", "District Agency", "Implementing Agency", "CGO( Central Government Organization)"],
  "CGO( Central Government Organization)": ["CGO( Central Government Organization)"],
};

const ROLE_ADDITIONAL_SCOPE = {
  "Ministry Admin": [],
  "State Agency": ["same_state"],
  "District Agency": ["same_district"],
  "Implementing Agency": ["same_district"],
  "Line Ministry": [],
  "CGO( Central Government Organization)": ["same_creator"],
};

const PROJECT_UNIT_OFFICER_TYPES = {
  DISTRICT_OFFICER: "DISTRICT_OFFICER",
  FIELD_OFFICER: "FIELD_OFFICER",
};

const ALLOWED_INIT_CREATOR_ROLES = [
  "District Agency",
  "State Agency",
  "CGO( Central Government Organization)",
  "Implementing Agency",
];

const LIST_V2_SORT_KEYS = ["createdAt"];
const LIST_V2_SORT_ORDERS = ["ASC", "DESC"];
const LIST_BY_ROLE_SORT_KEYS = ["updatedAt", "projectName", "totalProjectCost"];
const LIST_BY_ROLE_SORT_ORDERS = ["ASC", "DESC"];
const PROJECT_PHYSICAL_STATUS_FILTERS = [
  "Completed",
  "Not Started",
  "Work In Progress",
  "All",
];

const _UNIT_COMPLETED_SQL = `(
  SELECT COALESCE(SUM(COALESCE(pud."noOfUnitsCompleted",0)+COALESCE(pud."noOfUnitsCompletedNotFunctional",0)+COALESCE(pud."noOfUnitsFunctional",0)),0)
  FROM "projectUnitDetails" pud
  WHERE pud."projectId"="projects"."Id" AND (pud."isDeleted"=0 OR pud."isDeleted" IS NULL)
)`;
const _UNIT_WIP_SQL = `(
  SELECT COALESCE(SUM(COALESCE(pud."noOfUnitsWorkInProgress",0)),0)
  FROM "projectUnitDetails" pud
  WHERE pud."projectId"="projects"."Id" AND (pud."isDeleted"=0 OR pud."isDeleted" IS NULL)
)`;
const _EFFECTIVE_UNITS_SQL = `GREATEST(COALESCE("projects"."nUnits",0)-COALESCE("projects"."droppedUnitsNumber",0),0)`;

const buildPhysicalStatusLiteral = (status) => {
  if (status === "Completed")
    return db.Sequelize.literal(`${_EFFECTIVE_UNITS_SQL}>0 AND ${_UNIT_COMPLETED_SQL}>=${_EFFECTIVE_UNITS_SQL}`);
  if (status === "Work In Progress")
    return db.Sequelize.literal(`NOT(${_EFFECTIVE_UNITS_SQL}>0 AND ${_UNIT_COMPLETED_SQL}>=${_EFFECTIVE_UNITS_SQL}) AND ${_UNIT_WIP_SQL}>0`);
  if (status === "Not Started")
    return db.Sequelize.literal(`${_UNIT_COMPLETED_SQL}=0 AND ${_UNIT_WIP_SQL}=0`);
  return null;
};

const parseBooleanQueryFilter = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  const val = String(value).toLowerCase().trim();
  if (val === "") return null;
  // Accept true/false and 1/0 — FE often sends isPmjvk=1 to match the DB column.
  if (val === "true" || val === "1") return true;
  if (val === "false" || val === "0") return false;
  return null;
};

const parseIdList = (value) => {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    return value.map((id) => String(id).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
  }
  return [];
};

/** qs turns a repeated param into an object once it passes arrayLimit. */
const parseIndexedQueryObject = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const keys = Object.keys(value);
  if (!keys.length || !keys.every((key) => /^\d+$/.test(key))) return [];
  return keys
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => String(value[key]).trim())
    .filter(Boolean);
};

const resolvePqProjectTypeIds = (value) => {
  const parsed = parseIdList(value);
  const ids = parsed.length > 0 ? parsed : parseIndexedQueryObject(value);
  return [...new Set(ids)].sort();
};

/** One cgoId or a comma-separated list (`id1` or `id1,id2`). */
const parseCgoIdList = (value) => {
  if (value === undefined || value === null || value === "") return [];
  const source = Array.isArray(value) || typeof value === "string" ? value : String(value);
  return [...new Set(parseIdList(source))].sort();
};

const isTruthyFlag = (value) =>
  value === true || value === 1 || String(value).toLowerCase() === "true";

const GREATER_THAN_150_CR_UNIT_COST_THRESHOLD = 15000;

const MAX_UNIT_COST_SQL = `(
  SELECT MAX(pud."unitCost")
  FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND pud."isDeleted" = 0
)`;

const buildMaxUnitCostFields = (maxUnitCost) => ({
  maxUnitCost: maxUnitCost ?? null,
  isGreaterThan150CrProject:
    maxUnitCost != null && maxUnitCost > GREATER_THAN_150_CR_UNIT_COST_THRESHOLD,
});

const buildMaxUnitCostFilterLiteral = (isGreaterThan150CrProject) => {
  if (isGreaterThan150CrProject === true) {
    return db.sequelize.literal(
      `(${MAX_UNIT_COST_SQL}) > ${GREATER_THAN_150_CR_UNIT_COST_THRESHOLD}`
    );
  }
  if (isGreaterThan150CrProject === false) {
    return db.sequelize.literal(
      `((${MAX_UNIT_COST_SQL}) IS NULL OR (${MAX_UNIT_COST_SQL}) <= ${GREATER_THAN_150_CR_UNIT_COST_THRESHOLD})`
    );
  }
  return null;
};

const buildMajorInitiativeTypeIdsFilterLiteral = (typeIds) => {
  if (!typeIds?.length) return null;
  const escapedIds = typeIds.map((id) => db.sequelize.escape(String(id))).join(", ");
  return db.sequelize.literal(`(
    SELECT COUNT(DISTINCT pmit."majorInitiativeTypeId")
    FROM "projectMajorInitiativeTypes" pmit
    WHERE pmit."projectId" = "projects"."Id"
      AND pmit."majorInitiativeTypeId" IN (${escapedIds})
  ) = ${typeIds.length}`);
};

const parseProjectPhysicalStatusFilter = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const trimmed = String(value).trim();
  if (trimmed === "All") return null;
  if (!PROJECT_PHYSICAL_STATUS_FILTERS.includes(trimmed)) {
    const error = new Error(
      `Invalid projectPhysicalStatus. Allowed values: ${PROJECT_PHYSICAL_STATUS_FILTERS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  return trimmed;
};

const normalizeProjectCostFilter = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
};

const buildListByRoleOrderClause = (sortKey, sortOrder) => {
  const resolvedSortKey = sortKey || "projectName";
  const resolvedSortOrder = (sortOrder || "ASC").toUpperCase();

  if (!LIST_BY_ROLE_SORT_KEYS.includes(resolvedSortKey)) {
    const error = new Error(
      `Invalid sortKey. Allowed values: ${LIST_BY_ROLE_SORT_KEYS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  if (!LIST_BY_ROLE_SORT_ORDERS.includes(resolvedSortOrder)) {
    const error = new Error(
      `Invalid sortOrder. Allowed values: ${LIST_BY_ROLE_SORT_ORDERS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  if (resolvedSortKey === "updatedAt") {
    return [["updatedAt", resolvedSortOrder]];
  }
  if (resolvedSortKey === "totalProjectCost") {
    return [[db.sequelize.col("financialDetails.totalProjectCost"), resolvedSortOrder]];
  }
  return [["projectName", resolvedSortOrder]];
};

const computeListByRolePhysicalProgressPercent = (
  totalCompletedUnits,
  totalEffectiveUnits
) =>
  gt(totalEffectiveUnits, 0)
    ? toTruncatedNumber(min(100, mul(div(totalCompletedUnits, totalEffectiveUnits), 100)))
    : gte(totalCompletedUnits, totalEffectiveUnits)
      ? 100
      : 0;

// (utilized / support) * 100, trimmed toward zero to 2 decimal places.
// A zero or missing share cannot be divided, so the percent is 0.
const computeListByRoleFinancialProgressPercent = (shareSupport, totalUtilized) => {
  const support = D(shareSupport);
  const utilized = D(totalUtilized);
  return gt(support, 0)
    ? toTruncatedNumber(mul(div(utilized, support), 100))
    : 0;
};

const computeListByRoleStateFinancialProgressPercent = (shareSupport, totalUtilized) =>
  computeListByRoleFinancialProgressPercent(shareSupport, totalUtilized);

const toExportRupeesFromLakhs = (lakhsValue) =>
  toNumber(lakhsToRupees(lakhsValue));

const toExportUnitCostRupees = (unitCost) => {
  const value = D(unitCost);
  // Same heuristic as units-list mapping: small values are treated as lakhs.
  return toNumber(lt(value, 10000) ? lakhsToRupees(value) : value);
};

// projectUnitDetails.unitCost is in lakhs for migrated units (up to ~33,000) but in rupees
// for some units created in the new portal; no unit costs 1,00,000 lakh.
const toExportUnitDetailCostRupees = (unitCost) => {
  const value = D(unitCost);
  return toNumber(lt(value, 100000) ? lakhsToRupees(value) : value);
};

const buildProjectListByRoleExportRows = (
  rows,
  unitStatsByProjectId = new Map(),
  ucShareByProjectId = new Map(),
  legacyExpenditureByProjectId = new Map()
) =>
  rows.map((project, index) => {
    const fin = project.financialDetails;
    const ucShare = ucShareByProjectId.get(project.Id) || {};
    const totalUnits = toNumber(project.nUnits);
    const unitStats = unitStatsByProjectId.get(project.Id) || {
      totalDroppedUnits: 0,
      totalCompletedUnits: 0,
      totalFunctionalUnits: 0,
      totalWipUnits: 0,
      totalToBeDroppedUnits: 0,
    };
    const totalDroppedUnits = toNumber(unitStats.totalDroppedUnits);
    const totalCompletedUnits = toNumber(unitStats.totalCompletedUnits);
    const totalFunctionalUnits = toNumber(unitStats.totalFunctionalUnits);
    const totalWipUnits = toNumber(unitStats.totalWipUnits);
    const totalToBeDroppedUnits = toNumber(unitStats.totalToBeDroppedUnits);
    const totalEffectiveUnits = toNumber(max(0, sub(totalUnits, totalDroppedUnits)));
    const unitsNotStarted = toNumber(
      max(
        0,
        sub(
          sub(sub(totalEffectiveUnits, totalCompletedUnits), totalWipUnits),
          totalToBeDroppedUnits
        )
      )
    );
    const centralShare = toExportRupeesFromLakhs(fin?.centralSupport);
    // Same stored columns the project detail screen shows: totalCentralUcReceived
    // (lakhs → rupees) and central_share_bill (already rupees) — the migrated
    // old-portal figure that FMS adjusts on every PAO approval/reversal. Summing only
    // Closed bills missed legacy bills the old portal counted.
    const totalCentralUcReceived = toExportRupeesFromLakhs(fin?.totalCentralUcReceived);
    const totalCentralBilledAmount = toNumber(D(fin?.central_share_bill));
    const totalUtilization = toNumber(
      add(totalCentralUcReceived, totalCentralBilledAmount)
    );
    const utilizationPending = toNumber(sub(centralShare, totalUtilization));
    // Same Completed/WIP/Not Started rules as list-by-role physical-status filters
    // (completed/WIP unit sums only — no expensive attachment EXISTS scan). A project
    // with every unit dropped is "Dropped", as on the old portal.
    const projectPhysicalStatus = getProjectPhysicalStatus({
      totalUnits,
      totalEffectiveUnits,
      totalFunctionalUnits,
      totalCompletedUnits,
      totalWipUnits,
    });
    const legacyExpenditureLakh = legacyExpenditureByProjectId.get(project.Id);

    return {
      sno: index + 1,
      projectId: project.projectUniqueId || project.Id,
      stateName: project.cgo?.name || project.district?.state?.name || project.stateName || "",
      districtName:
        project.block?.district?.name || project.district?.name || project.districtName || "",
      blockName: project.blockTownName || "",
      ecNumber: project.ec_number || project.ecNumber || "",
      sharingRatio: formatProjectSharingRatio(project.sharingRatio) || "",
      approvalYear: project.approvalFinancialYear?.value || "",
      ecMeetingDate: project.ec_meeting_date || "",
      asDate: project.asDate || "",
      projectName: project.projectName || "",
      sectorName: project.sector?.name || "",
      pqProjectType: project.pqProjectType?.name || "",
      projectType: project.projectType?.name || "",
      projectSubType: project.projectSubType?.name || "",
      totalCost: toExportRupeesFromLakhs(fin?.totalProjectCost),
      unitCost: unitStats.maxUnitCost != null
        ? toExportUnitDetailCostRupees(unitStats.maxUnitCost)
        : toExportUnitCostRupees(project.unit_cost),
      centralShare,
      stateShare: toExportRupeesFromLakhs(fin?.stateSupport),
      totalCentralRelease: toExportRupeesFromLakhs(fin?.total_central_release),
      totalStateRelease: toExportRupeesFromLakhs(fin?.total_state_release),
      numberOfUnits: totalUnits,
      unitsCompleted: totalCompletedUnits,
      unitsDropped: totalDroppedUnits,
      workInProgressUnits: totalWipUnits,
      unitsToBeDropped: totalToBeDroppedUnits,
      unitsNotStarted,
      totalCentralUcReceived,
      totalCentralExpenditure: toExportRupeesFromLakhs(
        legacyExpenditureLakh ?? fin?.total_central_expenditure
      ),
      totalCentralBilledAmount,
      // Project-level CFI return is not stored on projects; filled on SNA summary rows.
      totalReturnToCfi: 0,
      totalUtilization,
      utilizationPending,
      projectPhysicalStatus,
    };
  });

const emptySnaReleaseExportRow = (sno, stateOrCgoName, totalCentralRelease, totalReturnToCfi) => ({
  sno,
  projectId: "",
  stateName: stateOrCgoName || "",
  districtName: "",
  blockName: "",
  ecNumber: "",
  sharingRatio: "",
  approvalYear: "",
  ecMeetingDate: "",
  asDate: "",
  projectName: "SNA Release",
  sectorName: "",
  pqProjectType: "",
  projectType: "",
  projectSubType: "",
  totalCost: 0,
  unitCost: 0,
  centralShare: 0,
  stateShare: 0,
  totalCentralRelease: toNumber(totalCentralRelease),
  totalStateRelease: 0,
  numberOfUnits: 0,
  unitsCompleted: 0,
  unitsDropped: 0,
  workInProgressUnits: 0,
  unitsToBeDropped: 0,
  unitsNotStarted: 0,
  totalCentralUcReceived: 0,
  totalCentralExpenditure: 0,
  totalCentralBilledAmount: 0,
  totalReturnToCfi: toNumber(totalReturnToCfi),
  totalUtilization: 0,
  utilizationPending: 0,
  projectPhysicalStatus: "",
});

/**
 * Aggregate cgoCentralRelease + cfiReturns by state / CGO for export footer rows.
 * Amounts in those tables are stored in lakhs (same as finance-admin exports).
 * approvalYear on list-by-role is the financialYears.Id — reused as financialYear filter.
 * Total Central Release from cgoCentralRelease always limited to FY value >= 2023-24.
 */
const buildSnaReleaseSummaryExportRows = async ({
  financialYearId = null,
  stateId = null,
  cgoIds = [],
  hideCgoProjects = false,
  hideNonCgoProjects = false,
  startSno = 1,
} = {}) => {
  const where = {};
  if (financialYearId) {
    where.financialYear = financialYearId;
  }

  if (Array.isArray(cgoIds) && cgoIds.length > 0) {
    where.cgoId = { [Op.in]: cgoIds };
  } else if (hideNonCgoProjects === true) {
    where.cgoId = { [Op.ne]: null };
  } else if (hideCgoProjects === true) {
    where.cgoId = null;
    if (stateId) where.stateId = stateId;
  } else if (stateId) {
    where.stateId = stateId;
  }

  const include = [
    { model: db.states, as: "state", attributes: ["name"], required: false },
    { model: db.cgos, as: "cgo", attributes: ["name"], required: false },
  ];

  // Total Central Release (cgoCentralRelease): only FY >= 2023-24 for state/CGO footer rows.
  const releaseInclude = [
    ...include,
    {
      model: db.financialYears,
      as: "financialYearDetails",
      attributes: [],
      required: true,
      where: { value: { [Op.gte]: "2023-24" } },
    },
  ];

  const [releaseRows, cfiRows] = await Promise.all([
    db.cgoCentralRelease.findAll({
      attributes: ["stateId", "cgoId", "amount"],
      where,
      include: releaseInclude,
    }),
    db.cfiReturns.findAll({
      attributes: ["stateId", "cgoId", "amount"],
      where,
      include,
    }),
  ]);

  const byEntity = new Map();
  const upsert = (row, amountField) => {
    const cgoIdVal = row.cgoId || null;
    const stateIdVal = row.stateId || null;
    // Prefer CGO when present (matches finance-admin State/CGO display).
    const isCgo = Boolean(cgoIdVal);
    const key = isCgo ? `cgo:${cgoIdVal}` : stateIdVal ? `state:${stateIdVal}` : null;
    if (!key) return;

    const name = row.cgo?.name || row.state?.name || "";
    const existing = byEntity.get(key) || {
      key,
      isCgo,
      name,
      totalCentralReleaseLakhs: D(0),
      totalReturnToCfiLakhs: D(0),
    };
    if (name) existing.name = name;
    existing[amountField] = add(existing[amountField], row.amount);
    byEntity.set(key, existing);
  };

  for (const row of releaseRows) {
    upsert(row, "totalCentralReleaseLakhs");
  }
  for (const row of cfiRows) {
    upsert(row, "totalReturnToCfiLakhs");
  }

  const entities = [...byEntity.values()].sort((a, b) => {
    if (a.isCgo !== b.isCgo) return a.isCgo ? 1 : -1;
    return String(a.name || "").localeCompare(String(b.name || ""), undefined, {
      sensitivity: "base",
    });
  });

  return entities.map((entity, index) =>
    emptySnaReleaseExportRow(
      startSno + index,
      entity.name,
      lakhsToRupees(entity.totalCentralReleaseLakhs),
      lakhsToRupees(entity.totalReturnToCfiLakhs)
    )
  );
};

const buildUnitsListByRoleExportRows = (rows) =>
  rows.map((row, index) => {
    const plain = row.get ? row.get({ plain: true }) : row;
    return {
      sno: index + 1,
      unitCode: plain.unitCode ?? "",
      titleOrProjectName: plain.titleOrProjectName ?? "",
      isPmjvk:
        plain.project?.isPmjvk === 1
          ? "Yes"
          : plain.project?.isPmjvk === 0
            ? "No"
            : "",
      pqProjectTypeName: plain.project?.pqProjectType?.name ?? "",
      projectState: plain.project?.state?.name ?? "",
      projectBlock: plain.project?.block?.name ?? "",
      projectDistrict: plain.project?.district?.name ?? "",
      unitState: plain.state?.name ?? "",
      unitBlock: plain.block?.name ?? "",
      unitDistrict: plain.district?.name ?? "",
      unitCost: toNumberOrNull(plain.unitCost) ?? "",
    };
  });

const buildProjectDisplayStatus = (
  currentLevelStatus,
  approvalPipeline,
  currentLevelIndex
) => {
  const status = currentLevelStatus ?? "";
  const levelIndex = Number.isInteger(currentLevelIndex) ? currentLevelIndex : 0;
  const levelRoles = Array.isArray(approvalPipeline?.[levelIndex])
    ? approvalPipeline[levelIndex].filter(Boolean)
    : [];

  if (!levelRoles.length) {
    return null;
  }

  return `${status} at ${levelRoles.join(", ")}`;
};

const projectDisplayStatusSql = (tableAlias = "projects") => {
  const table = tableAlias.startsWith('"') ? tableAlias : `"${tableAlias}"`;
  const pipelineLevel = `COALESCE(${table}."approvalPipeline"::jsonb -> COALESCE(${table}."currentLevelIndex", 0), '[]'::jsonb)`;
  const rolesAgg = `(
    SELECT string_agg(elem, ', ')
    FROM jsonb_array_elements_text(${pipelineLevel}) AS elem
  )`;

  return `CASE
    WHEN ${rolesAgg} IS NULL OR ${rolesAgg} = '' THEN NULL
    ELSE CONCAT(COALESCE(${table}."currentLevelStatus", ''), ' at ', ${rolesAgg})
  END`;
};

const resolveListV2ActorContext = async (actorId) => {
  const currentUser = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["Id", "name"] }],
  });

  if (!currentUser) {
    throw new Error("User not found");
  }

  const currentRoleName = currentUser.role?.name;
  const allowedCreatorRoleNames =
    ROLE_PROJECT_VISIBILITY[currentRoleName] || [currentRoleName];
  const additionalScopeChecks = ROLE_ADDITIONAL_SCOPE[currentRoleName] || [];

  const creatorRoles = await db.roles.findAll({
    attributes: ["Id"],
    where: {
      name: { [Op.in]: allowedCreatorRoleNames },
    },
  });

  return {
    currentUser,
    allowedCreatorRoleIds: creatorRoles.map((role) => role.Id),
    additionalScopeChecks,
  };
};

const UC_SEARCH_STATE_SCOPED_ROLES = new Set([
  "State Agency",
  "State Officer",
  "Implementing Agency",
]);

const UC_SEARCH_DISTRICT_SCOPED_ROLES = new Set([
  "District Officer",
  "Field Officer",
  "District Agency",
]);

const resolveUcSearchStateId = async ({ stateId = null, actorId = null } = {}) => {
  if (!actorId) {
    return stateId || null;
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });

  const roleName = actor?.role?.name;
  if (!roleName) {
    return stateId || null;
  }

  // State-scoped roles must only see their own state's projects.
  if (UC_SEARCH_STATE_SCOPED_ROLES.has(roleName) && actor.stateId) {
    return actor.stateId;
  }

  // District-scoped roles: keep assigned state when present.
  if (UC_SEARCH_DISTRICT_SCOPED_ROLES.has(roleName)) {
    return actor.stateId || null;
  }

  // Ministry / Admin / national roles: ignore accidental user.stateId from the client.
  return null;
};

const searchProjects = async (options = {}) => {
  const {
    search = null,
    minUcPercentage = null,
    maxUcPercentage = null,
    hideActivePostSnaUcProjects = false,
    hideActiveUcReconciliationProjects = false,
    hideActiveTenderReconciliationProjects = false,
    hideActiveQprDropsProjects = false,
    hideActiveSparshBillsProjects = false,
    hideCgoProjects = false,
    excludeCgoProjects = false,
    actorId = null,
    sectorId = null,
    districtId = null,
    cgoId = null,
    projectType = null,
    yearApproval = null,
    page = 1,
    size = 100,
    isGreaterThan150CrProject = null,
    majorInitiativeTypeIds = null,
    majorInitiativeTypesIds = null,
    tenderPage = false,
  } = options;

  const stateId = await resolveUcSearchStateId({
    stateId: options.stateId || null,
    actorId,
  });

  const isTenderPage = tenderPage === true;
  const parsedMinUc =
    minUcPercentage != null && minUcPercentage !== ""
      ? Number(minUcPercentage)
      : null;
  const parsedMaxUc =
    maxUcPercentage != null && maxUcPercentage !== ""
      ? Number(maxUcPercentage)
      : 100;
  // tenderPage uses an inclusive [min, max] band (allows min === max).
  // Default reconciliation mode still requires max > min to enable the filter.
  const applyUcFilter =
    parsedMinUc != null &&
    !Number.isNaN(parsedMinUc) &&
    !Number.isNaN(parsedMaxUc) &&
    (isTenderPage
      ? parsedMaxUc >= parsedMinUc
      : parsedMaxUc > parsedMinUc);
  const resolvedIsGreaterThan150CrProject = parseBooleanQueryFilter(
    isGreaterThan150CrProject
  );
  const resolvedMajorInitiativeTypeIds = [
    ...new Set(parseIdList(majorInitiativeTypeIds || majorInitiativeTypesIds)),
  ].sort();

  const andConditions = [];

  if (search) {
    const escaped = search.replace(/[%_]/g, (m) => `\\${m}`);

    // Users also search by a unit's own code (e.g. "SK225ED202544072") rather
    // than its parent project's code — resolve those to project IDs separately
    // so a matching unit surfaces its project without duplicating project rows
    // per matching unit (which a direct join would do).
    const matchedUnits = await db.projectUnitDetails.findAll({
      attributes: ["projectId"],
      where: {
        [Op.and]: [
          { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
          {
            [Op.or]: [
              { unitCode: { [Op.iLike]: `%${escaped}%` } },
              { unitId: { [Op.iLike]: `%${escaped}%` } },
            ],
          },
        ],
      },
      raw: true,
    });
    const unitProjectIds = [...new Set(matchedUnits.map((r) => r.projectId))];

    andConditions.push({
      [Op.or]: [
        { projectUniqueId: { [Op.iLike]: `%${escaped}%` } },
        { projectName: { [Op.iLike]: `%${escaped}%` } },
        ...(unitProjectIds.length ? [{ Id: { [Op.in]: unitProjectIds } }] : []),
      ],
    });
  }

  if (stateId) {
    andConditions.push({ stateId });
  }
  if (districtId) {
    andConditions.push({ districtId });
  }
  if (hideCgoProjects) {
    andConditions.push({ cgoId: null });
  } else if (cgoId) {
    andConditions.push({ cgoId });
  }
  if (sectorId) {
    andConditions.push({ sectorId });
  }
  if (projectType) {
    andConditions.push({ projectTypeId: projectType });
  }
  if (yearApproval) {
    andConditions.push({ yearApproval });
  }
  if (hideActivePostSnaUcProjects) {
    andConditions.push({ hasActivePostSnaUc: false });
  }
  if (hideActiveUcReconciliationProjects) {
    andConditions.push({ hasActiveUcReconciliation: false });
  }
  if (hideActiveTenderReconciliationProjects) {
    andConditions.push({ hasActiveTenderReconciliation: false });
  }
  if (hideActiveQprDropsProjects) {
    andConditions.push({ hasActiveQprDrops: false });
  }
  if (hideActiveSparshBillsProjects) {
    andConditions.push({ hasActiveSparshBills: false });
  }
  if (excludeCgoProjects) {
    andConditions.push({
      [Op.or]: [{ typeString: null }, { typeString: { [Op.ne]: "central" } }],
    });
  }

  const maxUnitCostFilterLiteral = buildMaxUnitCostFilterLiteral(
    resolvedIsGreaterThan150CrProject
  );
  if (maxUnitCostFilterLiteral) {
    andConditions.push(maxUnitCostFilterLiteral);
  }

  const majorInitiativeTypeIdsFilterLiteral = buildMajorInitiativeTypeIdsFilterLiteral(
    resolvedMajorInitiativeTypeIds
  );
  if (majorInitiativeTypeIdsFilterLiteral) {
    andConditions.push(majorInitiativeTypeIdsFilterLiteral);
  }

  if (andConditions.length === 0 && !applyUcFilter) {
    return [];
  }

  const financialInclude = {
    model: db.projectFinancialDetails,
    as: "financialDetails",
    required: applyUcFilter,
    attributes: ["centralSupport", "stateSupport", "totalCentralUcReceived", "totalStateUcReceived"],
    ...(applyUcFilter
      ? {
          where: {
            centralSupport: { [Op.gt]: 0 },
          },
        }
      : {}),
  };
  const refStatusInclude = {
    model: db.refStatuses,
    as: "refStatus",
    required: true,
    attributes: [],
    where: { name: { [Op.in]: ["APPROVED", "APPROVED BY SLC"] } },
  };

  const queryOptions = {
    attributes: [
      "Id",
      "projectUniqueId",
      "projectName",
      "projectEndDate",
      "expectedCompletionDate",
      "stateId",
      "districtId",
      "cgoId",
      "nUnits",
      "hasActivePostSnaUc",
      "hasActiveUcReconciliation",
      "hasActiveTenderReconciliation",
      "hasActiveQprDrops",
      "hasActiveSparshBills",
      [db.sequelize.literal(MAX_UNIT_COST_SQL), "maxUnitCost"],
    ],
    include: [
      financialInclude,
      refStatusInclude,
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        include: [{ model: db.states, as: "state", attributes: ["name"] }],
      },
      {
        model: db.sectors,
        as: "sector",
        attributes: ["Id", "name"],
        required: false,
      },
      {
        model: db.projectTypes,
        as: "projectType",
        attributes: ["Id", "name"],
        required: false,
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["Id", "value"],
        required: false,
      },
      {
        model: db.cgos,
        as: "cgo",
        attributes: ["Id", "name"],
        required: false,
      },
    ],
    ...(andConditions.length > 0 ? { where: { [Op.and]: andConditions } } : {}),
  };

  const rows = await db.projects.findAll(queryOptions);
  const aggregatesById = await fetchUcAggregatesForProjects(rows);
  const searchLower = search ? search.toLowerCase() : null;

  const getMatchRank = (project) => {
    if (!searchLower) return 1;
    const id = (project.projectUniqueId || "").toLowerCase();
    const name = (project.projectName || "").toLowerCase();
    if (id === searchLower || name === searchLower) return 1;
    if (id.startsWith(searchLower) || name.startsWith(searchLower)) return 2;
    return 3;
  };

  const emptyUcAgg = {
    certLakh: 0,
    certStateLakh: 0,
    billsLakh: 0,
    billsStateLakh: 0,
    pfmsLakh: 0,
    pfmsStateLakh: 0,
    cachedCentralLakh: 0,
    cachedStateLakh: 0,
  };
  const getProjectUcShare = (project) =>
    buildUcShareSummaryFromProject(
      project,
      aggregatesById.get(project.Id) || emptyUcAgg
    );
  const getUtilizationPercentage = (project) => {
    const ucShare = getProjectUcShare(project);
    return computeListByRoleFinancialProgressPercent(
      ucShare.totalShareAgainstCenter,
      ucShare.totalUtilizedAgainstCenter
    );
  };

  let filteredRows = rows;
  if (applyUcFilter) {
    filteredRows = rows.filter((project) => {
      const pct = getUtilizationPercentage(project);
      if (isTenderPage) {
        return pct >= parsedMinUc && pct <= parsedMaxUc;
      }
      // Eligibility is no longer percentage-band based (98-99.9% was dropped —
      // a project can sit at 98.06% with Rs 16,000 remaining on a large budget
      // and that's too big a jump for a single reconciliation, while a small-
      // budget project at 80% might only need Rs 800). Two criteria instead:
      if (pct > 100) return true;
      const ucShare = getProjectUcShare(project);
      const remainingRupees = lakhsToRupees(
        sub(ucShare.totalShareAgainstCenter, ucShare.totalUtilizedAgainstCenter)
      );
      // Strictly > 0: a project already at exactly 100% (Rs 0 remaining) stays
      // excluded, matching the "exactly 100% is not eligible" rule.
      if (remainingRupees.gt(0) && remainingRupees.lte(1000)) return true;
      return false;
    });
  }

  const sortedRows = filteredRows.sort((a, b) => {
    const rankDiff = getMatchRank(a) - getMatchRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (a.projectUniqueId || "").localeCompare(b.projectUniqueId || "");
  });

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.min(100, Math.max(1, parseInt(size, 10) || 100));
  const offset = (pageNum - 1) * sizeNum;
  const total = sortedRows.length;
  const limitedRows = sortedRows.slice(offset, offset + sizeNum);

  const projectIds = limitedRows.map((project) => project.Id);
  const unitStatsByProjectId = new Map();
  if (projectIds.length > 0) {
    const unitRows = await db.projectUnitDetails.findAll({
      attributes: ["projectId", "droppedUnit"],
      where: {
        projectId: { [Op.in]: projectIds },
        [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
      },
    });

    for (const unit of unitRows) {
      const current = unitStatsByProjectId.get(unit.projectId) || {
        droppedUnits: 0,
      };
      current.droppedUnits = toNumber(add(current.droppedUnits, unit.droppedUnit));
      unitStatsByProjectId.set(unit.projectId, current);
    }
  }

  const results = limitedRows.map((project) => {
    const unitStats = unitStatsByProjectId.get(project.Id) || {
      droppedUnits: 0,
    };
    const nUnits = Number(project.nUnits) || 0;
    const effectiveUnits = Math.max(0, nUnits - unitStats.droppedUnits);
    const maxUnitCost = toNumberOrNull(project.getDataValue("maxUnitCost"));
    const ucShare = getProjectUcShare(project);

    return {
      Id: project.Id,
      projectUniqueId: project.projectUniqueId,
      projectUniqueCode: project.projectUniqueId,
      projectName: project.projectName,
      sectorName: project.sector?.name || null,
      projectTypeName: project.projectType?.name || null,
      approvalYear: project.approvalFinancialYear?.value || null,
      effectiveUnits,
      unitCost: maxUnitCost,
      ...buildMaxUnitCostFields(maxUnitCost),
      stateName: project.district?.state?.name || null,
      districtName: project.district?.name || null,
      cgoId: project.cgoId || null,
      cgo: project.cgo
        ? { Id: project.cgo.Id, name: project.cgo.name }
        : null,
      hasActivePostSnaUc: Boolean(project.hasActivePostSnaUc),
      hasActiveUcReconciliation: Boolean(project.hasActiveUcReconciliation),
      hasActiveTenderReconciliation: Boolean(project.hasActiveTenderReconciliation),
      hasActiveQprDrops: Boolean(project.hasActiveQprDrops),
      hasActiveSparshBills: Boolean(project.hasActiveSparshBills),
      ...(search ? { match_rank: getMatchRank(project) } : {}),
      ...(project.financialDetails
        ? { utilizationPercentage: getUtilizationPercentage(project) }
        : {}),
      totalSanctioned: toNumber(lakhsToRupees(ucShare.totalShareAgainstCenter)),
      totalUtilized: toNumber(lakhsToRupees(ucShare.totalUtilizedAgainstCenter)),
      totalUcAmount: toNumber(lakhsToRupees(ucShare.totalUcRemainingAgainstCenter)),
      totalSanctionedAgainstState: toNumber(lakhsToRupees(ucShare.totalShareAgainstState)),
      totalUtilizedAgainstState: toNumber(lakhsToRupees(ucShare.totalUtilizedAgainstState)),
      totalUcAmountAgainstState: toNumber(lakhsToRupees(ucShare.totalUcRemainingAgainstState)),
      totalUcAgainstCenter: ucShare.totalUcAgainstCenter,
      totalUcAgainstState: ucShare.totalUcAgainstState,
      totalBillAmountAgainstCenter: ucShare.totalBillAmountAgainstCenter,
      totalBillAmountAgainstState: ucShare.totalBillAmountAgainstState,
      completedAt: project.projectEndDate || project.expectedCompletionDate || null,
    };
  });

  return {
    results,
    pagination: {
      total,
      page: pageNum,
      size: sizeNum,
      totalPages: Math.ceil(total / sizeNum) || 0,
    },
  };
};

const applyListV2VisibilityFilters = async ({
  where,
  currentUser,
  allowedCreatorRoleIds,
  additionalScopeChecks,
  createdByRole,
}) => {
  if (createdByRole) {
    if (!ALLOWED_INIT_CREATOR_ROLES.includes(createdByRole)) {
      const error = new Error(
        `Invalid createdByRole. Allowed values: ${ALLOWED_INIT_CREATOR_ROLES.join(", ")}`
      );
      error.statusCode = 400;
      throw error;
    }

    const creatorRole = await db.roles.findOne({
      attributes: ["Id"],
      where: { name: createdByRole },
    });

    if (!creatorRole) {
      const error = new Error(`Role not found: ${createdByRole}`);
      error.statusCode = 400;
      throw error;
    }

    if (
      allowedCreatorRoleIds.length > 0 &&
      !allowedCreatorRoleIds.includes(creatorRole.Id)
    ) {
      const error = new Error(
        "You are not allowed to filter projects by this creator role"
      );
      error.statusCode = 403;
      throw error;
    }

    where.createdByRole = creatorRole.Id;
  } else if (allowedCreatorRoleIds.length > 0) {
    where.createdByRole = { [Op.in]: allowedCreatorRoleIds };
  }

  if (additionalScopeChecks.includes("state")) {
    where.createdByState = currentUser.stateId || null;
  }
  if (additionalScopeChecks.includes("district")) {
    where.createdByDistrict = currentUser.districtId || null;
  }
  if (additionalScopeChecks.includes("same_creator")) {
    where.createdBy = currentUser.Id;
  }
};

const DISTRICT_SCOPED_PROJECT_ROLES = ["District Agency", "Implementing Agency"];
const STATE_SCOPED_PROJECT_ROLE = "State Agency";

const isScopedIdDifferent = (left, right) =>
  String(left ?? "") !== String(right ?? "");

const validateProjectOverviewGeoAccess = (actor, project, { districtId, stateId }) => {
  const roleName = actor?.role?.name;
  if (!roleName) return;

  const actorDistrictId = actor.districtId ?? null;
  const actorStateId = actor.stateId ?? null;

  if (DISTRICT_SCOPED_PROJECT_ROLES.includes(roleName)) {
    if (
      districtId !== undefined &&
      isScopedIdDifferent(districtId, actorDistrictId)
    ) {
      throw new Error("Invalid: districtId must match your assigned district");
    }
    if (
      stateId !== undefined &&
      isScopedIdDifferent(stateId, actorStateId)
    ) {
      throw new Error("Invalid: stateId must match your assigned state");
    }

    const creatorDistrictMismatch = isScopedIdDifferent(
      project.createdByDistrict,
      actorDistrictId
    );
    const creatorStateMismatch = isScopedIdDifferent(
      project.createdByState,
      actorStateId
    );
    if (creatorDistrictMismatch && creatorStateMismatch) {
      throw new Error(
        "Invalid: you are not allowed to update this project outside your district and state"
      );
    }
  }

  if (roleName === STATE_SCOPED_PROJECT_ROLE) {
    if (
      stateId !== undefined &&
      isScopedIdDifferent(stateId, actorStateId)
    ) {
      throw new Error("Invalid: stateId must match your assigned state");
    }
    if (isScopedIdDifferent(project.createdByState, actorStateId)) {
      throw new Error(
        "Invalid: you are not allowed to update this project outside your state"
      );
    }
  }
};

const ALLOWED_SUBMIT_ROLES = [
  "District Agency",
  "Implementing Agency",
  "Line Ministry",
  "Ministry Admin",
];
const ALLOWED_BATCH_SUBMIT_ROLES = ["CGO( Central Government Organization)", "State Agency"];
const ALLOWED_APPROVE_REJECT_ROLES = ["Line Ministry", "Ministry Admin"];
const ALLOWED_SAVE_FINANCIAL_PLANNING_ROLES = ["State", "CGO( Central Government Organization)"];
const PROJECT_LEVEL_STATUS = {
  DRAFT: "Draft",
  REVIEW_PENDING: "Review Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
const APPROVE_REJECT_ACTIONS = [
  PROJECT_LEVEL_STATUS.APPROVED,
  PROJECT_LEVEL_STATUS.REJECTED,
];

const getCurrentFinancialYearStart = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  return month >= 3 ? year : year - 1;
};

const formatBatchSequenceNumber = (existingBatchCount) =>
  String(existingBatchCount + 1).padStart(4, "0");

const buildBatchSlug = (stateShortName, financialYearStart, sequenceNumber) =>
  `${stateShortName}-${financialYearStart}-${sequenceNumber}`;

const buildLastRemarkUpdate = (remarks) =>
  remarks !== undefined ? { lastRemark: remarks } : {};

const recordProjectApprovalChange = async ({
  projectId,
  action,
  levelIndex,
  previousStatus,
  newStatus,
  remarks,
  actorId,
  actorRoleId = null,
  batchId = null,
  transaction = null,
}) => {
  await db.projectApprovalLogs.create(
    {
      projectId,
      action,
      levelIndex,
      previousStatus,
      newStatus,
      remarks: remarks ?? null,
      actorId,
      actorRoleId,
      batchId,
      createdBy: actorId,
      updatedBy: actorId,
    },
    { transaction }
  );
};

const APPROVAL_PIPELINE_TEMPLATES = {
  "District Agency": [
    ["District Agency"],
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "Implementing Agency": [
    ["Implementing Agency"],
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "State Agency": [
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "CGO( Central Government Organization)": [
    ["CGO( Central Government Organization)"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
};

const PROJECT_UNIT_OFFICER_TYPE_VALUES = Object.values(PROJECT_UNIT_OFFICER_TYPES);
const FIELD_OFFICER_ROLE_NAME = "Field Officer";
const DISTRICT_OFFICER_ROLE_NAME = "District Officer";
const STATE_OFFICER_ROLE_NAME = "State Officer";
const STATE_AGENCY_ROLE_NAME = "State Agency";
const DISTRICT_AGENCY_ROLE_NAME = "District Agency";
const NIGRANI_OFFICER_ROLE_ORDER = [
  STATE_OFFICER_ROLE_NAME,
  DISTRICT_OFFICER_ROLE_NAME,
  FIELD_OFFICER_ROLE_NAME,
];
const NIGRANI_OFFICER_ROLE_NAME_SET = new Set(NIGRANI_OFFICER_ROLE_ORDER);
const PROJECT_UNIT_OFFICER_TYPE_TO_ROLE = {
  [PROJECT_UNIT_OFFICER_TYPES.DISTRICT_OFFICER]: DISTRICT_OFFICER_ROLE_NAME,
  [PROJECT_UNIT_OFFICER_TYPES.FIELD_OFFICER]: FIELD_OFFICER_ROLE_NAME,
};
const ROLE_BASED_LISTING_STATE_ROLES = [STATE_AGENCY_ROLE_NAME, STATE_OFFICER_ROLE_NAME, "Implementing Agency"];
const ROLE_BASED_LISTING_DISTRICT_ROLES = [DISTRICT_OFFICER_ROLE_NAME, FIELD_OFFICER_ROLE_NAME, DISTRICT_AGENCY_ROLE_NAME];
const CGO_ORG_ROLE_NAME = "CGO( Central Government Organization)";
const CGO_FIELD_OFFICER_ROLE_NAME = "CGO Field Officer";
const CGO_DISTRICT_OFFICER_ROLE_NAME = "CGO District Officer";
const CGO_STATE_OFFICER_ROLE_NAME = "CGO State Officer";
/** Normal FO + CGO FO — both count as "field officer" for assignment stats/filters. */
const FIELD_OFFICER_ROLE_NAMES = [
  FIELD_OFFICER_ROLE_NAME,
  CGO_FIELD_OFFICER_ROLE_NAME,
];
const ROLE_BASED_LISTING_CGO_ROLES = [
  CGO_ORG_ROLE_NAME,
  CGO_FIELD_OFFICER_ROLE_NAME,
  CGO_DISTRICT_OFFICER_ROLE_NAME,
  CGO_STATE_OFFICER_ROLE_NAME,
];
const ROLE_BASED_LISTING_CGO_DISTRICT_ROLES = [
  CGO_FIELD_OFFICER_ROLE_NAME,
  CGO_DISTRICT_OFFICER_ROLE_NAME,
];

const buildOfficerAssignmentExistsSql = (roleName) => `
  EXISTS (
    SELECT 1
    FROM "userProjects" up
    INNER JOIN "users" u ON u."Id" = up."userId"
    INNER JOIN "roles" r ON r."Id" = u."roleId"
    INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
    WHERE pud."projectId" = "projects"."Id"
      AND r."name" = '${roleName}'
      AND up."isActive" = true
      AND COALESCE(pud."isNigrani", 0) = 1
  )
`;

const buildOfficerAssignmentNotExistsSql = (roleName) => `
  NOT EXISTS (
    SELECT 1
    FROM "userProjects" up
    INNER JOIN "users" u ON u."Id" = up."userId"
    INNER JOIN "roles" r ON r."Id" = u."roleId"
    INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
    WHERE pud."projectId" = "projects"."Id"
      AND r."name" = '${roleName}'
      AND up."isActive" = true
      AND COALESCE(pud."isNigrani", 0) = 1
  )
`;

const buildAnyOfficerAssignmentExistsSql = (roleNames) => {
  const rolesSql = roleNames.map((name) => `'${name}'`).join(", ");
  return `
  EXISTS (
    SELECT 1
    FROM "userProjects" up
    INNER JOIN "users" u ON u."Id" = up."userId"
    INNER JOIN "roles" r ON r."Id" = u."roleId"
    INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
    WHERE pud."projectId" = "projects"."Id"
      AND r."name" IN (${rolesSql})
      AND up."isActive" = true
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
  )
`;
};

const FIELD_OFFICER_ASSIGNED_EXISTS_SQL = buildAnyOfficerAssignmentExistsSql(
  FIELD_OFFICER_ROLE_NAMES
);
// FO "unassigned" = project has ≥1 non-dropped nigrani unit with no active FO or CGO FO (partial OK).
// Differs from state/district officer "0", which still means fully unassigned.
const FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "projectUnitDetails" pud
    WHERE pud."projectId" = "projects"."Id"
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
      AND NOT EXISTS (
        SELECT 1
        FROM "userProjects" up
        INNER JOIN "users" u ON u."Id" = up."userId"
        INNER JOIN "roles" r ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id"
          AND up."isActive" = true
          AND r."name" IN (${FIELD_OFFICER_ROLE_NAMES.map((n) => `'${n}'`).join(", ")})
      )
  )
`;
const CGO_FIELD_OFFICER_ASSIGNED_EXISTS_SQL = buildOfficerAssignmentExistsSql(
  CGO_FIELD_OFFICER_ROLE_NAME
);
const CGO_FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "projectUnitDetails" pud
    WHERE pud."projectId" = "projects"."Id"
      AND COALESCE(pud."isNigrani", 0) = 1
      AND NOT EXISTS (
        SELECT 1
        FROM "userProjects" up
        INNER JOIN "users" u ON u."Id" = up."userId"
        INNER JOIN "roles" r ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id"
          AND up."isActive" = true
          AND r."name" = '${CGO_FIELD_OFFICER_ROLE_NAME}'
      )
  )
`;
const STATE_OFFICER_ASSIGNED_EXISTS_SQL = buildOfficerAssignmentExistsSql(STATE_OFFICER_ROLE_NAME);
const STATE_OFFICER_NOT_ASSIGNED_EXISTS_SQL = buildOfficerAssignmentNotExistsSql(STATE_OFFICER_ROLE_NAME);
const DISTRICT_OFFICER_ASSIGNED_EXISTS_SQL = buildOfficerAssignmentExistsSql(DISTRICT_OFFICER_ROLE_NAME);
const DISTRICT_OFFICER_NOT_ASSIGNED_EXISTS_SQL = buildOfficerAssignmentNotExistsSql(DISTRICT_OFFICER_ROLE_NAME);

const ELIGIBLE_GEO_TAGGED_UNIT_WHERE = {
  // refStatusId: 1,
  lat: { [Op.ne]: null },
  lng: { [Op.ne]: null },
  [Op.and]: [
    { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ],
};

/** Projects with at least one active Nigrani unit (isNigrani = 1, not deleted/dropped). */
const GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL = `
 EXISTS (
  SELECT 1
  FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND COALESCE(pud."isNigrani", 0) = 1
    AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
    AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
)
`;

const applyOfficerAssignmentFilter = (conditions, assignedFlag, assignedSql, unassignedSql) => {
  if (
    assignedFlag === "1" ||
    assignedFlag === 1 ||
    assignedFlag === true ||
    String(assignedFlag).toLowerCase() === "true"
  ) {
    conditions.push(db.sequelize.literal(assignedSql));
  } else if (
    assignedFlag === "0" ||
    assignedFlag === 0 ||
    assignedFlag === false ||
    String(assignedFlag).toLowerCase() === "false"
  ) {
    conditions.push(db.sequelize.literal(unassignedSql));
  }
};

const isOfficerAssignmentFilterApplied = (assignedFlag) =>
  assignedFlag === "1" ||
  assignedFlag === 1 ||
  assignedFlag === true ||
  String(assignedFlag).toLowerCase() === "true" ||
  assignedFlag === "0" ||
  assignedFlag === 0 ||
  assignedFlag === false ||
  String(assignedFlag).toLowerCase() === "false";

const EMPTY_OFFICER_ASSIGNMENT_COUNTS = {
  fieldOfficerAssignedCount: 0,
  fieldOfficerUnassignedCount: 0,
  stateOfficerAssignedCount: 0,
  stateOfficerUnassignedCount: 0,
  districtOfficerAssignedCount: 0,
  districtOfficerUnassignedCount: 0,
  atLeastOneOfficerAssignedCount: 0,
  noOfficerAssignedCount: 0,
};

const toJoinOnlyIncludes = (includes) =>
  includes.map((include) => {
    const joinOnly = {
      ...include,
      attributes: [],
    };

    if (include.include) {
      joinOnly.include = include.include.map((nested) => ({
        ...nested,
        attributes: [],
      }));
    }

    return joinOnly;
  });

const getOfficerAssignmentProjectCounts = async (
  baseWhere,
  listIncludes,
  { projectIds: precomputedProjectIds = null } = {}
) => {
  let projectIds = precomputedProjectIds;

  if (!projectIds) {
    const filteredRows = await projects.findAll({
      attributes: ["Id"],
      where: baseWhere,
      include: toJoinOnlyIncludes(listIncludes),
      distinct: true,
      col: "projects.Id",
      raw: true,
    });
    projectIds = filteredRows.map((row) => row.Id);
  }

  const total = projectIds.length;
  if (total === 0) {
    return { ...EMPTY_OFFICER_ASSIGNMENT_COUNTS };
  }

  const [assignmentCounts] = await db.sequelize.query(
    `
      SELECT
        COUNT(DISTINCT CASE
          WHEN r."name" IN (:fieldOfficerRoles)
           AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
          THEN pud."projectId"
        END)::int AS "fieldOfficerAssignedCount",
        COUNT(DISTINCT CASE WHEN r."name" = :stateOfficerRole THEN pud."projectId" END)::int AS "stateOfficerAssignedCount",
        COUNT(DISTINCT CASE WHEN r."name" = :districtOfficerRole THEN pud."projectId" END)::int AS "districtOfficerAssignedCount",
        COUNT(DISTINCT pud."projectId")::int AS "atLeastOneOfficerAssignedCount"
      FROM "userProjects" up
      INNER JOIN "users" u ON u."Id" = up."userId"
      INNER JOIN "roles" r ON r."Id" = u."roleId"
      INNER JOIN "projectUnitDetails" pud ON up."projectId" = pud."Id"
      WHERE up."isActive" = true
        AND COALESCE(pud."isNigrani", 0) = 1
        AND pud."projectId" IN (:projectIds)
        AND r."name" IN (:nigraniOfficerRoles)
    `,
    {
      replacements: {
        fieldOfficerRoles: FIELD_OFFICER_ROLE_NAMES,
        stateOfficerRole: STATE_OFFICER_ROLE_NAME,
        districtOfficerRole: DISTRICT_OFFICER_ROLE_NAME,
        projectIds,
        // Include CGO FO so fieldOfficerAssignedCount can see those assignments.
        nigraniOfficerRoles: [
          ...NIGRANI_OFFICER_ROLE_ORDER,
          CGO_FIELD_OFFICER_ROLE_NAME,
        ],
      },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  // Matches fieldOfficerAssigned=0 filter: ≥1 non-dropped nigrani unit with no active FO/CGO FO.
  const [foPartialUnassigned] = await db.sequelize.query(
    `
      SELECT COUNT(DISTINCT pud."projectId")::int AS "fieldOfficerUnassignedCount"
      FROM "projectUnitDetails" pud
      WHERE COALESCE(pud."isNigrani", 0) = 1
        AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
        AND pud."projectId" IN (:projectIds)
        AND NOT EXISTS (
          SELECT 1
          FROM "userProjects" up
          INNER JOIN "users" u ON u."Id" = up."userId"
          INNER JOIN "roles" r ON r."Id" = u."roleId"
          WHERE up."projectId" = pud."Id"
            AND up."isActive" = true
            AND r."name" IN (:fieldOfficerRoles)
        )
    `,
    {
      replacements: {
        projectIds,
        fieldOfficerRoles: FIELD_OFFICER_ROLE_NAMES,
      },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  const fieldOfficerAssignedCount = Number(
    assignmentCounts?.fieldOfficerAssignedCount || 0
  );
  const fieldOfficerUnassignedCount = Number(
    foPartialUnassigned?.fieldOfficerUnassignedCount || 0
  );
  const stateOfficerAssignedCount = Number(
    assignmentCounts?.stateOfficerAssignedCount || 0
  );
  const districtOfficerAssignedCount = Number(
    assignmentCounts?.districtOfficerAssignedCount || 0
  );
  const atLeastOneOfficerAssignedCount = Number(
    assignmentCounts?.atLeastOneOfficerAssignedCount || 0
  );

  return {
    fieldOfficerAssignedCount,
    fieldOfficerUnassignedCount,
    stateOfficerAssignedCount,
    stateOfficerUnassignedCount: total - stateOfficerAssignedCount,
    districtOfficerAssignedCount,
    districtOfficerUnassignedCount: total - districtOfficerAssignedCount,
    atLeastOneOfficerAssignedCount,
    noOfficerAssignedCount: total - atLeastOneOfficerAssignedCount,
  };
};

const applyRoleBasedListingScope = async (where, actorId) => {
  if (!actorId) {
    return;
  }

  const actor = await db.users.findByPk(actorId, {
    attributes: ["stateId", "districtId", "cgoId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });

  if (!actor?.role?.name) {
    return;
  }

  const roleName = actor.role.name;

  if (ROLE_BASED_LISTING_CGO_ROLES.includes(roleName)) {
    if (!actor.cgoId) {
      return;
    }
    where.cgoId = { [db.Sequelize.Op.in]: [actor.cgoId] };

    if (
      ROLE_BASED_LISTING_CGO_DISTRICT_ROLES.includes(roleName) &&
      actor.districtId
    ) {
      where.districtId = { [db.Sequelize.Op.in]: [actor.districtId] };
    } else if (roleName === CGO_STATE_OFFICER_ROLE_NAME && actor.stateId) {
      where.stateId = { [db.Sequelize.Op.in]: [actor.stateId] };
    }
    return;
  }

  if (ROLE_BASED_LISTING_STATE_ROLES.includes(roleName) && actor.stateId) {
    where.stateId = { [db.Sequelize.Op.in]: [actor.stateId] };
    where.cgoId = null;
    return;
  }

  if (ROLE_BASED_LISTING_DISTRICT_ROLES.includes(roleName) && actor.districtId) {
    where.districtId = { [db.Sequelize.Op.in]: [actor.districtId] };
    where.cgoId = null;
  }
};

/** True when listing is narrowed to a state or district (query filter or actor role scope). */
const hasStateOrDistrictListingScope = (where = {}, stateId = null, districtId = null) =>
  Boolean(stateId) ||
  Boolean(districtId) ||
  where.stateId != null ||
  where.districtId != null;

const isCentralTypeString = (typeString) =>
  typeof typeString === "string" &&
  typeString.trim().toLowerCase().startsWith("central");

const getFirstGeoTaggedUnitsByProjectId = async (projectIds) => {
  if (!projectIds.length) {
    return new Map();
  }

  const units = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      ...ELIGIBLE_GEO_TAGGED_UNIT_WHERE,
    },
    attributes: ["Id", "projectId", "unitId", "unitCode", "lat", "lng"],
    order: [["Id", "ASC"]],
  });

  const unitsByProjectId = new Map();
  for (const unit of units) {
    if (!unitsByProjectId.has(unit.projectId)) {
      unitsByProjectId.set(unit.projectId, unit);
    }
  }

  return unitsByProjectId;
};

const getMajorInitiativeTypesByProjectId = async (projectIds) => {
  if (!projectIds.length) {
    return new Map();
  }

  const mappings = await db.projectMajorInitiativeTypes.findAll({
    where: { projectId: { [Op.in]: projectIds } },
    attributes: ["projectId"],
    include: [
      {
        model: db.majorInitiativeTypes,
        as: "majorInitiativeType",
        attributes: ["Id", "name"],
        required: true,
      },
    ],
  });

  const typesByProjectId = new Map();
  for (const mapping of mappings) {
    const list = typesByProjectId.get(mapping.projectId) || [];
    list.push({
      Id: mapping.majorInitiativeType.Id,
      name: mapping.majorInitiativeType.name,
    });
    typesByProjectId.set(mapping.projectId, list);
  }

  for (const list of typesByProjectId.values()) {
    list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  }

  return typesByProjectId;
};

const updateProjectMajorInitiativeTypes = async (
  projectId,
  majorInitiativeTypeIds = []
) => {
  const resolvedProjectId = String(projectId || "").trim();
  if (!resolvedProjectId) {
    const error = new Error("Project ID is required");
    error.statusCode = 400;
    throw error;
  }

  if (!Array.isArray(majorInitiativeTypeIds)) {
    const error = new Error("majorInitiativeTypeIds must be an array");
    error.statusCode = 400;
    throw error;
  }

  const resolvedTypeIds = [
    ...new Set(
      majorInitiativeTypeIds
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    ),
  ];

  const project = await projects.findByPk(resolvedProjectId, {
    attributes: ["Id"],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  if (resolvedTypeIds.length > 0) {
    const existingTypes = await db.majorInitiativeTypes.findAll({
      where: { Id: { [Op.in]: resolvedTypeIds } },
      attributes: ["Id"],
      raw: true,
    });
    const existingIds = new Set(existingTypes.map((row) => row.Id));
    const missingIds = resolvedTypeIds.filter((id) => !existingIds.has(id));
    if (missingIds.length > 0) {
      const error = new Error(
        `Invalid majorInitiativeTypeIds: ${missingIds.join(", ")}`
      );
      error.statusCode = 400;
      throw error;
    }
  }

  const transaction = await db.sequelize.transaction();
  try {
    await db.projectMajorInitiativeTypes.destroy({
      where: { projectId: resolvedProjectId },
      transaction,
    });

    if (resolvedTypeIds.length > 0) {
      await db.projectMajorInitiativeTypes.bulkCreate(
        resolvedTypeIds.map((majorInitiativeTypeId) => ({
          Id: genrateUUI(),
          projectId: resolvedProjectId,
          majorInitiativeTypeId,
        })),
        { transaction }
      );
    }

    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  await invalidateProjectCache(resolvedProjectId);

  const typesByProjectId = await getMajorInitiativeTypesByProjectId([
    resolvedProjectId,
  ]);

  return {
    projectId: resolvedProjectId,
    majorInitiativeTypes: typesByProjectId.get(resolvedProjectId) || [],
  };
};

const getProjectValidationStatuses = async (projectIds) => {
  if (!projectIds.length) {
    return new Map();
  }

  const units = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    include: [
      {
        model: db.projectUnitOfficers,
        as: "officers",
        required: false,
        where: { isActive: true },
        attributes: ["Id", "officerId", "officerType", "isActive"],
      },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: { entityType: { [db.Sequelize.Op.in]: NIGRANI_ATTACHMENT_ENTITY_TYPES } },
        attributes: ["Id", "entityId", "entityType", "attachmentType", "path", "name", "createdAt"],
      },
      {
        model: db.userProjects,
        as: "userProjects",
        required: false,
        attributes: ["Id", "userId", "projectId", "status"],
      },
    ],
    attributes: [
      "Id",
      "projectId",
      "droppedUnit",
      "noOfUnitsCompleted",
      "noOfUnitsCompletedNotFunctional",
      "noOfUnitsFunctional",
    ],
  });

  const validationMap = new Map();
  for (const projectId of projectIds) {
    validationMap.set(projectId, emptyValidationStatus());
  }

  const photoCutoff = monthsAgo(NIGRANI_PHOTO_MAX_AGE_MONTHS);
  for (const unit of units) {
    const status = validationMap.get(unit.projectId);
    if (!status) continue;
    accumulateUnitValidation(status, unit, photoCutoff);
  }

  return validationMap;
};

const ACTIVE_UNIT_DETAIL_WHERE = {
  // refStatusId: 1,
  [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
};

const getProjectUnitStatsByProjectId = async (projectIds) => {
  if (!projectIds.length) {
    return new Map();
  }

  const [droppedRows, completedRows, wipRows, attachedRows, geoTaggedRows] = await Promise.all([
    db.projectUnitDetails.findAll({
      attributes: [
        "projectId",
        [db.sequelize.fn("SUM", db.sequelize.col("droppedUnit")), "totalDroppedUnits"],
      ],
      where: {
        projectId: { [Op.in]: projectIds },
        ...ACTIVE_UNIT_DETAIL_WHERE,
      },
      group: ["projectId"],
      raw: true,
    }),
    db.projectUnitDetails.findAll({
      attributes: [
        "projectId",
        [
          db.sequelize.fn(
            "SUM",
            db.sequelize.literal(
              'COALESCE("noOfUnitsCompleted", 0) + COALESCE("noOfUnitsCompletedNotFunctional", 0) + COALESCE("noOfUnitsFunctional", 0)'
            )
          ),
          "totalCompletedUnits",
        ],
        [
          db.sequelize.fn("SUM", db.sequelize.col("noOfUnitsFunctional")),
          "totalFunctionalUnits",
        ],
      ],
      where: {
        projectId: { [Op.in]: projectIds },
        ...ACTIVE_UNIT_DETAIL_WHERE,
      },
      group: ["projectId"],
      raw: true,
    }),
    db.projectUnitDetails.findAll({
      attributes: [
        "projectId",
        [db.sequelize.fn("SUM", db.sequelize.col("noOfUnitsWorkInProgress")), "totalWipUnits"],
      ],
      where: {
        projectId: { [Op.in]: projectIds },
        ...ACTIVE_UNIT_DETAIL_WHERE,
      },
      group: ["projectId"],
      raw: true,
    }),
    db.projectUnitDetails.findAll({
      attributes: [
        "projectId",
        [db.sequelize.fn("COUNT", db.sequelize.col("Id")), "unitsWithAttachments"],
      ],
      where: {
        projectId: { [Op.in]: projectIds },
        ...ACTIVE_UNIT_DETAIL_WHERE,
        [Op.and]: db.sequelize.literal(`EXISTS (
          SELECT 1 FROM "attachments" a
          WHERE a."entityId"::text = "projectUnitDetails"."Id"::text
            AND (
              a."attachmentType" IN ('PHOTO1','PHOTO2','UNIT_PHOTO','image','video','audio')
              OR a."entityType" IN ('PROJECT_UNIT_IMAGE','image','PROJECT_UNIT_VIDEO','PROJECT_UNIT_AUDIO','PROJECT_UNIT')
            )
        )`),
      },
      group: ["projectId"],
      raw: true,
    }),
    db.projectUnitDetails.findAll({
      attributes: [
        "projectId",
        [db.sequelize.fn("COUNT", db.sequelize.col("Id")), "totalGeoTaggedUnits"],
      ],
      where: {
        projectId: { [Op.in]: projectIds },
        lat: { [Op.ne]: null },
        lng: { [Op.ne]: null },
        ...ACTIVE_UNIT_DETAIL_WHERE
      },
      group: ["projectId"],
      raw: true,
    }),
  ]);

  const statsByProjectId = new Map(
    projectIds.map((projectId) => [
      projectId,
      {
        totalDroppedUnits: 0,
        totalCompletedUnits: 0,
        totalFunctionalUnits: 0,
        totalWipUnits: 0,
        unitsWithAttachments: 0,
        totalGeoTaggedUnits: 0,
      },
    ])
  );

  for (const row of droppedRows) {
    const stats = statsByProjectId.get(row.projectId);
    if (stats) {
      stats.totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    }
  }

  for (const row of completedRows) {
    const stats = statsByProjectId.get(row.projectId);
    if (stats) {
      stats.totalCompletedUnits = Number(row.totalCompletedUnits || 0);
      stats.totalFunctionalUnits = Number(row.totalFunctionalUnits || 0);
    }
  }

  for (const row of wipRows) {
    const stats = statsByProjectId.get(row.projectId);
    if (stats) {
      stats.totalWipUnits = Number(row.totalWipUnits || 0);
    }
  }

  for (const row of attachedRows) {
    const stats = statsByProjectId.get(row.projectId);
    if (stats) {
      stats.unitsWithAttachments = Number(row.unitsWithAttachments || 0);
    }
  }

  for (const row of geoTaggedRows) {
    const stats = statsByProjectId.get(row.projectId);
    if (stats) {
      stats.totalGeoTaggedUnits = Number(row.totalGeoTaggedUnits || 0);
    }
  }

  return statsByProjectId;
};

/** Single aggregate query for export-only unit columns (no attachment/geo scans). */
const getProjectUnitStatsForExportByProjectId = async (projectIds) => {
  if (!projectIds.length) {
    return new Map();
  }

  const rows = await db.projectUnitDetails.findAll({
    attributes: [
      "projectId",
      [db.sequelize.fn("SUM", db.sequelize.col("droppedUnit")), "totalDroppedUnits"],
      [
        db.sequelize.fn(
          "SUM",
          db.sequelize.literal(
            'COALESCE("noOfUnitsCompleted", 0) + COALESCE("noOfUnitsCompletedNotFunctional", 0) + COALESCE("noOfUnitsFunctional", 0)'
          )
        ),
        "totalCompletedUnits",
      ],
      [
        db.sequelize.fn("SUM", db.sequelize.col("noOfUnitsFunctional")),
        "totalFunctionalUnits",
      ],
      [db.sequelize.fn("SUM", db.sequelize.col("noOfUnitsWorkInProgress")), "totalWipUnits"],
      [db.sequelize.fn("SUM", db.sequelize.col("noOfUnitsTobedropped")), "totalToBeDroppedUnits"],
      // Unit cost as the old portal exported it; projects.unit_cost is unreliable.
      [db.sequelize.fn("MAX", db.sequelize.cast(db.sequelize.col("unitCost"), "NUMERIC")), "maxUnitCost"],
    ],
    where: {
      projectId: { [Op.in]: projectIds },
      ...ACTIVE_UNIT_DETAIL_WHERE,
    },
    group: ["projectId"],
    raw: true,
  });

  const statsByProjectId = new Map(
    projectIds.map((projectId) => [
      projectId,
      {
        totalDroppedUnits: 0,
        totalCompletedUnits: 0,
        totalFunctionalUnits: 0,
        totalWipUnits: 0,
        totalToBeDroppedUnits: 0,
      },
    ])
  );

  for (const row of rows) {
    const stats = statsByProjectId.get(row.projectId);
    if (!stats) continue;
    stats.totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    stats.totalCompletedUnits = Number(row.totalCompletedUnits || 0);
    stats.totalFunctionalUnits = Number(row.totalFunctionalUnits || 0);
    stats.totalWipUnits = Number(row.totalWipUnits || 0);
    stats.totalToBeDroppedUnits = Number(row.totalToBeDroppedUnits || 0);
    stats.maxUnitCost = row.maxUnitCost;
  }

  return statsByProjectId;
};

// Central expenditure (lakhs) recorded on the legacy UC certificates, keyed by projects.Id.
// This is what the old portal exported; projectFinancialDetails.total_central_expenditure
// is a sum of unit-level expenditure and is often a fraction of it. A legacy project with
// no certificate has 0 (as on the old portal); only projects without a legacyId fall
// back to the stored column.
const getLegacyCentralExpenditureByProjectId = async (projects) => {
  const idByLegacyId = new Map();
  const result = new Map();
  for (const p of projects) {
    if (p.legacyId == null) continue;
    idByLegacyId.set(String(p.legacyId), p.Id);
    result.set(p.Id, 0);
  }
  if (!idByLegacyId.size) return result;

  const rows = await db.sequelize.query(
    `SELECT pmjvk_uc_legacy_id::text AS "legacyId",
            SUM(CAST(COALESCE(total_expenditure, 0) AS NUMERIC)) AS "expenditureLakh"
     FROM msdp_uc_certificate
     WHERE pmjvk_uc_legacy_id::text IN (:legacyIds)
     GROUP BY pmjvk_uc_legacy_id`,
    { replacements: { legacyIds: [...idByLegacyId.keys()] }, type: db.Sequelize.QueryTypes.SELECT }
  );
  for (const row of rows) {
    const projectId = idByLegacyId.get(row.legacyId);
    if (projectId) result.set(projectId, row.expenditureLakh);
  }
  return result;
};

// Projects with no projectName take the first unit's title, the same fallback the
// project detail API applies (applyProjectDisplayFallbacks). Mutates the rows.
const fillBlankProjectNamesFromFirstUnit = async (projects) => {
  const blank = projects.filter((p) => !String(p.projectName || "").trim());
  if (!blank.length) return;

  const rows = await db.sequelize.query(
    `SELECT DISTINCT ON (u."projectId") u."projectId", u."titleOrProjectName" AS title
     FROM "projectUnitDetails" u
     WHERE u."projectId" IN (:ids)
       AND (u."isDeleted" IS NULL OR u."isDeleted" = 0)
       AND NULLIF(TRIM(u."titleOrProjectName"), '') IS NOT NULL
     ORDER BY u."projectId", u."createdAt", u."Id"`,
    { replacements: { ids: blank.map((p) => p.Id) }, type: db.Sequelize.QueryTypes.SELECT }
  );
  const titleById = new Map(rows.map((row) => [row.projectId, row.title]));
  for (const p of blank) {
    if (titleById.has(p.Id)) p.projectName = titleById.get(p.Id);
  }
};

const PROJECT_UNIT_ASSIGN_FILTERS = {
  ALL: "ALL",
  DISTRICT_OFFICER_UNASSIGNED: "DISTRICT_OFFICER_UNASSIGNED",
  DISTRICT_OFFICER_ASSIGNED: "DISTRICT_OFFICER_ASSIGNED",
  FIELD_OFFICER_ASSIGNED: "FIELD_OFFICER_ASSIGNED",
  FIELD_OFFICER_UNASSIGNED: "FIELD_OFFICER_UNASSIGNED",
  BOTH_OFFICER_ASSIGNED: "BOTH_OFFICER_ASSIGNED",
  BOTH_OFFICER_UNASSIGNED: "BOTH_OFFICER_UNASSIGNED",
};
const PROJECT_UNIT_ASSIGN_FILTER_VALUES = Object.values(PROJECT_UNIT_ASSIGN_FILTERS);

// Allowed include options for getAllProjects (?include=projectMilestones,projectFinancialDetails,...)
const ALLOWED_INCLUDES = {
  projectMilestones: { model: db.projectMilestones, as: "projectMilestones" },
  financialDetails: { model: db.projectFinancialDetails, as: "financialDetails" },
  projectFinancialDetails: { model: db.projectFinancialDetails, as: "financialDetails" },
  landDetails: { model: db.projectLandDetails, as: "landDetails" },
  contactDetails: { model: db.projectContactDetails, as: "contactDetails" },
  tenderDetails: { model: db.projectTenderDetails, as: "tenderDetails" },
  contractor: { model: db.contractors, as: "contractor", required: false },
  fundingPartners: { model: db.projectFundingPartners, as: "fundingPartners" },
  unitDetails: { model: db.projectUnitDetails, as: "unitDetails" },
  sector: { model: db.sectors, as: "sector" },
  projectType: { model: db.projectTypes, as: "projectType" },
  district: { 
    model: db.districts, 
    as: "district",
    include: [{ model: db.states, as: "state" }]
  },
  state: { model: db.states, as: "state" },
  block: { model: db.blocks, as: "block" },
};

const getAllProjects = async (includeParam, page = 1, limit = 50) => {
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 50));
  const cacheKey = `pms:project:all:${includeParam || "default"}:${pageNum}:${limitNum}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;

  const include = [];
  const addedAs = new Set();
  if (includeParam && typeof includeParam === "string") {
    const keys = includeParam.split(",").map((k) => k.trim()).filter(Boolean);
    for (const key of keys) {
      const config = ALLOWED_INCLUDES[key];
      if (config && !addedAs.has(config.as)) {
        addedAs.add(config.as);
        include.push(config);
      }
    }
  } else {
    // backward compatibility: default to projectMilestones when no param
    include.push(ALLOWED_INCLUDES.projectMilestones);
  }

  const offset = (pageNum - 1) * limitNum;

  const { count, rows } = await projects.findAndCountAll({
    include,
    order: [
      ["createdAt", "DESC"],
      ["updatedAt", "DESC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,  // needed for correct count with associations
  });

  const result = {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
  await redisService.set(cacheKey, result, 3600);
  return result;
};

const getProjectList = async (
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  districtId = null,
  billDate = null,
  amount = null,
  bypassCache = "false",
  fieldOfficerAssigned = null,
  includeProjectAssignments = "false",
  stateOfficerAssigned = null,
  districtOfficerAssigned = null,
  roleBasedListing = "false",
  actorId = null
) => {
  const shouldIncludeAssignments = includeProjectAssignments === "true";
  const shouldApplyRoleBasedListing = roleBasedListing === "true";
  const cacheKey = `pms:project:list:${search}:${page}:${limit}:${onlyIncludeEligibleAmtProjects}:${stateName || ""}:${stateId || ""}:${districtId || ""}:${billDate || ""}:${amount || ""}:${fieldOfficerAssigned ?? ""}:${stateOfficerAssigned ?? ""}:${districtOfficerAssigned ?? ""}:${includeProjectAssignments}:${roleBasedListing}:${actorId || ""}`;
  let cached = null;
  if (bypassCache !== "true") {
    cached = await redisService.get(cacheKey);
  }
  if (cached) return cached;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 100);
  const offset = (pageNum - 1) * limitNum;
  const shouldOnlyIncludeEligible = onlyIncludeEligibleAmtProjects === "true";
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } }
    ];
  } else {
    // If no search, ensure projectName is not empty
    where.projectName = {
      [db.Sequelize.Op.and]: [
        { [db.Sequelize.Op.ne]: null },
        { [db.Sequelize.Op.ne]: "" },
      ],
    };
  }

  // 1. Drop Project (no need) - Exclude dropped projects case-insensitively
  where.status = {
    [db.Sequelize.Op.or]: [
      { [db.Sequelize.Op.eq]: null },
      { [db.Sequelize.Op.notILike]: '%drop%' }
    ]
  };

  // 2. UC 100% will not come - Exclude projects with 100% UC received
  andConditions.push(
    db.sequelize.literal(
      `("financialDetails"."centralSupport" IS NULL OR "financialDetails"."centralSupport" = 0 OR COALESCE("financialDetails"."totalCentralUcReceived", 0) < "financialDetails"."centralSupport")`
    )
  );

  // 3. If bill date 2026 or equal is before only pmjvk project else all
  if (billDate) {
    const dateParsed = new Date(billDate);
    if (!isNaN(dateParsed.getTime())) {
      const year = dateParsed.getFullYear();
      if (year >= 2026) {
        // Only include PMJVK scheme projects
        const pmjvkScheme = await db.projectSchemes.findOne({
          where: {
            [db.Sequelize.Op.or]: [
              { name: 'PMJVK' },
              { label: 'PMJVK' }
            ]
          }
        });
        if (pmjvkScheme) {
          where.projectSchemeId = pmjvkScheme.Id;
        }
      }
    }
  }

  // 4. Maximum eligibility amount / check with amount (Commented out to prevent missing project IDs in search when UC is below 100%)
  // if (amount && !isNaN(parseFloat(amount))) {
  //   let amtNum = parseFloat(amount);
  //   if (amtNum > 1000) {
  //     amtNum = amtNum / 100000.0;
  //   }
  //   andConditions.push(
  //     db.sequelize.literal(
  //       `(("financialDetails"."centralSupport") - (COALESCE("financialDetails"."totalCentralUcReceived", 0) + COALESCE("financialDetails"."total_billed_amount", 0))) >= ${amtNum}`
  //     )
  //   );
  // } else if (shouldOnlyIncludeEligible) {
  //   andConditions.push(
  //     db.sequelize.literal(
  //       `(("financialDetails"."centralSupport") - (COALESCE("financialDetails"."totalCentralUcReceived", 0) + COALESCE("financialDetails"."total_billed_amount", 0))) > 0`
  //     )
  //   );
  // }

  if (stateId) {
    where.stateId = stateId;
  }
  if (districtId) {
    where.districtId = districtId;
  }

  if (shouldApplyRoleBasedListing) {
    await applyRoleBasedListingScope(where, actorId);
  }

  // // only show approved projects (upstream fix) - support NULL for local DB
  // andConditions.push(
  //   db.sequelize.literal(
  //     `("projects"."refStatusId" = 1 OR "projects"."refStatusId" IS NULL)`
  //   )
  // );

  const baseAndConditions = [...andConditions];
  const listAndConditions = [...baseAndConditions];

  applyOfficerAssignmentFilter(
    listAndConditions,
    fieldOfficerAssigned,
    FIELD_OFFICER_ASSIGNED_EXISTS_SQL,
    FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );
  applyOfficerAssignmentFilter(
    listAndConditions,
    stateOfficerAssigned,
    STATE_OFFICER_ASSIGNED_EXISTS_SQL,
    STATE_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );
  applyOfficerAssignmentFilter(
    listAndConditions,
    districtOfficerAssigned,
    DISTRICT_OFFICER_ASSIGNED_EXISTS_SQL,
    DISTRICT_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );

  const buildWhereFromConditions = (conditions) => {
    const result = { ...where };
    if (conditions.length > 0) {
      result[db.Sequelize.Op.and] = conditions;
    }
    return result;
  };

  const baseWhere = buildWhereFromConditions(baseAndConditions);
  const listWhere = buildWhereFromConditions(listAndConditions);
  const fieldOfficerAssignedWhere = buildWhereFromConditions([
    ...baseAndConditions,
    db.sequelize.literal(FIELD_OFFICER_ASSIGNED_EXISTS_SQL),
  ]);
  const fieldOfficerUnassignedWhere = buildWhereFromConditions([
    ...baseAndConditions,
    db.sequelize.literal(FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL),
  ]);

  const listIncludes = [
    {
      model: db.districts,
      as: "district",
      attributes: ["name", "stateId"],
      required: !!stateName,
      include: [
        {
          model: db.states,
          as: "state",
          attributes: ["name"],
          required: !!stateName,
          where: stateName ? {
            name: {
              [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`
            }
          } : undefined
        },
      ],
    },
    {
      model: db.financialYears,
      as: "approvalFinancialYear",
      attributes: ["value"],
    },
    {
      model: db.sectors,
      as: "sector",
      attributes: ["name"],
    },
    {
      model: db.projectFinancialDetails,
      as: "financialDetails",
      attributes: ["centralSupport", "stateSupport", "totalCentralUcReceived", "central_share_bill", "totalProjectCost", "held_amount", "held_amount_central"],
      required: false,
    },
    {
      model: db.sharingRatios,
      as: "sharingRatio",
      attributes: ["central_share", "state_share"],
      required: false,
    },
  ];

  const [
    { count, rows },
    matchingProjectRows,
    fieldOfficerAssignedCount,
    fieldOfficerUnassignedCount,
  ] = await Promise.all([
    projects.findAndCountAll({
      attributes: [
        "Id",
        "projectUniqueId",
        "stateId",
        "sharingRatioId",
        [
          db.sequelize.literal(
            `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
          ),
          "projectName",
        ],
        [
          db.sequelize.literal(
            // total_billed_amount is plain rupees, unlike centralSupport/
            // totalCentralUcReceived — divide by 100000 before subtracting.
            SQL_REMAINING_CENTRAL_UC
          ),
          "maxEligibleAmt",
        ],
        [
          db.sequelize.literal(
            `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
          ),
          "blockName",
        ],
      ],
      where: listWhere,
      include: listIncludes,
      order: [
        [
          db.sequelize.literal(
            `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
          ),
          "ASC",
        ],
      ],
      limit: limitNum,
      offset,
      distinct: true,
    }),
    projects.findAll({
      attributes: ["Id", "nUnits"],
      where: listWhere,
      include: listIncludes,
      distinct: true,
      col: "projects.Id",
      raw: true,
    }),
    projects.findAndCountAll({
      attributes: ["Id"],
      where: fieldOfficerAssignedWhere,
      include: listIncludes,
      distinct: true,
    }).then(({ count: assignedCount }) => assignedCount),
    projects.findAndCountAll({
      attributes: ["Id"],
      where: fieldOfficerUnassignedWhere,
      include: listIncludes,
      distinct: true,
    }).then(({ count: unassignedCount }) => unassignedCount),
  ]);

  const totalUnitCount = matchingProjectRows.reduce(
    (sum, row) => sum + Number(row.nUnits || 0),
    0
  );

  const matchingProjectIds = matchingProjectRows.map((row) => row.Id);
  let totalDroppedUnits = 0;
  if (matchingProjectIds.length > 0) {
    totalDroppedUnits = Number(
      (await db.projectUnitDetails.sum("droppedUnit", {
        where: {
          projectId: { [db.Sequelize.Op.in]: matchingProjectIds },
          // refStatusId: 1,
          [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
        },
      })) || 0
    );
  }

  const totalEffectiveUnits = Math.max(0, totalUnitCount - totalDroppedUnits);

  const [geoTaggedUnitsByProjectId, validationStatusesByProjectId] = await Promise.all([
    getFirstGeoTaggedUnitsByProjectId(rows.map((project) => project.Id)),
    getProjectValidationStatuses(rows.map((project) => project.Id))
  ]);

  let assignmentsByProjectId = null;
  if (shouldIncludeAssignments) {
    const projectIds = rows.map((project) => project.Id);
    const assignmentGroups =
      projectIds.length > 0 ? await getProjectAssignments(projectIds) : [];
    assignmentsByProjectId = new Map(
      assignmentGroups.map(({ projectId, assignments }) => [projectId, assignments])
    );
  }

  const stateSharingRatios = await db.sharingRatios.findAll({
    where: { state_id: { [db.Sequelize.Op.ne]: null } }
  });
  const stateSRMap = new Map();
  for (const sr of stateSharingRatios) {
    stateSRMap.set(sr.state_id, sr);
  }

  // Transform to flat structure for backward compatibility
  const data = rows.map((project) => {
    const centralShare = D(project.financialDetails?.centralSupport);
    const stateShare = D(project.financialDetails?.stateSupport);

    let sr = project.sharingRatio;
    if (!sr && project.stateId) {
      sr = stateSRMap.get(project.stateId);
    }
    const sharingRatioStr = formatProjectSharingRatio(sr);

    const totalCentralUcReceived = D(project.financialDetails?.totalCentralUcReceived);
    // central_share_bill (not total_billed_amount) — this percentage is
    // against centralShare alone, so only the central portion of the billed
    // amount belongs in the numerator, not the combined central+state total.
    const centralShareBilledLakhs = rupeesToLakhs(project.financialDetails?.central_share_bill);
    // held_amount is the bill's full gross (central+state) held amount —
    // held_amount_central is its central-only slice; using the gross figure
    // here double-counts the state's share against centralShare, same class
    // of bug as using total_billed_amount instead of central_share_bill.
    const heldAmountLakhs        = D(project.financialDetails?.held_amount_central);
    // Same formula as Sparsh: (ucReceived + centralShareBilled + held) / centralShare
    const utilizationPercentage = gt(centralShare, 0)
      ? toFixedNumber(min(100, mul(div(add(totalCentralUcReceived, centralShareBilledLakhs, heldAmountLakhs), centralShare), 100)))
      : 0;

    const maxEligibleAmtLakhs = D(project.getDataValue("maxEligibleAmt"));
    const totalProjectCostLakhs = D(project.financialDetails?.totalProjectCost);

    const item = {
      Id: project.Id,
      projectName: project.getDataValue("projectName"),
      stateName: project.district?.state?.name || null,
      districtName: project.district?.name || null,
      yearOfApproval: project.approvalFinancialYear?.value || null,
      blockName: project.getDataValue("blockName"),
      projectUniqueId: project.projectUniqueId,
      maxEligibleAmt: toNumber(lakhsToRupees(maxEligibleAmtLakhs)),
      totalProjectCost: toNumber(lakhsToRupees(totalProjectCostLakhs)),
      utilizationPercentage,
      sectorName: project?.sector?.name || null,
      sharingRatio: sharingRatioStr,
      centralShare: toNumber(lakhsToRupees(centralShare)),
      stateShare: toNumber(lakhsToRupees(stateShare)),
    };

    const geoTaggedUnit = geoTaggedUnitsByProjectId.get(project.Id);
    item.isGeoTagged = !!geoTaggedUnit;
    item.firstGeoTaggedUnit = geoTaggedUnit
      ? {
          Id: geoTaggedUnit.Id,
          unitId: geoTaggedUnit.unitId,
          unitCode: geoTaggedUnit.unitCode,
          lat: geoTaggedUnit.lat,
          lng: geoTaggedUnit.lng,
        }
      : null;

    if (shouldIncludeAssignments) {
      item.assignments = assignmentsByProjectId.get(project.Id) || [];
    }

    const validationStatus =
      validationStatusesByProjectId.get(project.Id) || emptyValidationStatus();

    item.validationDetails = buildNigraniValidationDetails(project, validationStatus);

    return item;
  });

  const result = {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
    totalUnitCount,
    totalDroppedUnits,
    totalEffectiveUnits,
    fieldOfficerAssignedCount,
    fieldOfficerUnassignedCount,
  };
  await redisService.set(cacheKey, result, 3600);
  return result;
};

const getProjectListByRole = async (
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  districtId = null,
  cgoId = null,
  billDate = null,
  amount = null,
  bypassCache = "false",
  fieldOfficerAssigned = null,
  includeProjectAssignments = "false",
  stateOfficerAssigned = null,
  districtOfficerAssigned = null,
  cgoFieldOfficerAssigned = null,
  roleBasedListing = "false",
  actorId = null,
  onlyIncludeGeoTagEligibleProjects = "false",
  sectorId = null,
  projectId = null,
  minCost = null,
  maxCost = null,
  centralUcPending = null,
  stateUcPending = null,
  whetherGirlsCentric = null,
  isPmjvk = null,
  pqProjectTypeId = null,
  approvalYear = null,
  projectPhysicalStatus = null,
  sortKey = null,
  sortOrder = null,
  onlySelectIds = "false",
  fetchAllMatchingIds = "false",
  exportFlag = "false",
  exportFormat = "excel",
  hideActivePostSnaUcProjects = null,
  hideActiveUcReconciliationProjects = null,
  hideActiveTenderReconciliationProjects = null,
  hideActiveQprDropsProjects = null,
  hideActiveSparshBillsProjects = null,
  hideCgoProjects = null,
  hideNonCgoProjects = null,
  postSnaPage = null,
  isGreaterThan150CrProject = null,
  majorInitiativeTypeIds = null,
  ucPage = null,
  exportFollowsPagination = false
) => {
  const isExport = String(exportFlag).toLowerCase() === "true";
  const shouldOnlySelectIds = isTruthyFlag(onlySelectIds);
  const shouldFetchAllMatchingIds = isTruthyFlag(fetchAllMatchingIds);
  const shouldIncludeAssignments = includeProjectAssignments === "true";
  const shouldApplyRoleBasedListing = roleBasedListing === "true";
  const shouldOnlyIncludeGeoTagEligibleProjects = onlyIncludeGeoTagEligibleProjects === "true";
  const resolvedMinCost = normalizeProjectCostFilter(minCost);
  const resolvedMaxCost = normalizeProjectCostFilter(maxCost);
  const resolvedCentralUcPending = parseBooleanQueryFilter(centralUcPending);
  const resolvedStateUcPending = parseBooleanQueryFilter(stateUcPending);
  const resolvedWhetherGirlsCentric = parseBooleanQueryFilter(whetherGirlsCentric);
  const resolvedIsPmjvk = parseBooleanQueryFilter(isPmjvk);
  const resolvedHideActivePostSnaUcProjects = parseBooleanQueryFilter(
    hideActivePostSnaUcProjects
  );
  const resolvedHideActiveUcReconciliationProjects = parseBooleanQueryFilter(
    hideActiveUcReconciliationProjects
  );
  const resolvedHideActiveTenderReconciliationProjects = parseBooleanQueryFilter(
    hideActiveTenderReconciliationProjects
  );
  const resolvedHideActiveQprDropsProjects = parseBooleanQueryFilter(
    hideActiveQprDropsProjects
  );
  const resolvedHideActiveSparshBillsProjects = parseBooleanQueryFilter(
    hideActiveSparshBillsProjects
  );
  const resolvedHideCgoProjects = parseBooleanQueryFilter(hideCgoProjects);
  const resolvedHideNonCgoProjects = parseBooleanQueryFilter(hideNonCgoProjects);
  const resolvedPostSnaPage = parseBooleanQueryFilter(postSnaPage);
  const resolvedIsGreaterThan150CrProject = parseBooleanQueryFilter(
    isGreaterThan150CrProject
  );
  const resolvedUcPage = parseBooleanQueryFilter(ucPage) === true;
  const resolvedProjectPhysicalStatus = parseProjectPhysicalStatusFilter(projectPhysicalStatus);
  const resolvedPqProjectTypeIds = resolvePqProjectTypeIds(pqProjectTypeId);
  const resolvedCgoIds = parseCgoIdList(cgoId);
  const resolvedMajorInitiativeTypeIds = [
    ...new Set(parseIdList(majorInitiativeTypeIds)),
  ].sort();

  if (resolvedMinCost != null && resolvedMaxCost != null && resolvedMinCost > resolvedMaxCost) {
    const error = new Error("Invalid cost filter. minCost cannot be greater than maxCost.");
    error.statusCode = 400;
    throw error;
  }

  const cacheKey = `pms:project:listbyrole:v29:${search}:${page}:${limit}:${onlyIncludeEligibleAmtProjects}:${stateName || ""}:${stateId || ""}:${districtId || ""}:${resolvedCgoIds.join(",")}:${billDate || ""}:${amount || ""}:${fieldOfficerAssigned ?? ""}:${stateOfficerAssigned ?? ""}:${districtOfficerAssigned ?? ""}:${cgoFieldOfficerAssigned ?? ""}:${includeProjectAssignments}:${roleBasedListing}:${actorId || ""}:${onlyIncludeGeoTagEligibleProjects ?? ""}:${sectorId || ""}:${projectId || ""}:${minCost ?? ""}:${maxCost ?? ""}:${centralUcPending ?? ""}:${stateUcPending ?? ""}:${whetherGirlsCentric ?? ""}:${isPmjvk ?? ""}:${resolvedPqProjectTypeIds.join(",")}:${approvalYear || ""}:${projectPhysicalStatus || ""}:${hideActivePostSnaUcProjects ?? ""}:${hideActiveUcReconciliationProjects ?? ""}:${hideActiveTenderReconciliationProjects ?? ""}:${hideActiveQprDropsProjects ?? ""}:${hideActiveSparshBillsProjects ?? ""}:${hideCgoProjects ?? ""}:${hideNonCgoProjects ?? ""}:${postSnaPage ?? ""}:${isGreaterThan150CrProject ?? ""}:${resolvedMajorInitiativeTypeIds.join(",")}:${sortKey || ""}:${sortOrder || ""}:${onlySelectIds}:${fetchAllMatchingIds}`;
  let cached = null;
  if (!isExport && bypassCache !== "true") {
    cached = await redisService.get(cacheKey);
  }
  if (cached) return cached;
  const pageNum = shouldFetchAllMatchingIds ? 1 : Math.max(1, parseInt(page, 10) || 1);
  const limitNum =
    shouldFetchAllMatchingIds || (isExport && exportFollowsPagination !== true)
      ? null
      : Math.max(1, parseInt(limit, 10) || 100);
  const offset = limitNum != null ? (pageNum - 1) * limitNum : null;
  const shouldOnlyIncludeEligible = onlyIncludeEligibleAmtProjects === "true";
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } }
    ];
  }

  // 3. If bill date 2026 or equal is before only pmjvk project else all
  if (billDate) {
    const dateParsed = new Date(billDate);
    if (!isNaN(dateParsed.getTime())) {
      const year = dateParsed.getFullYear();
      if (year >= 2026) {
        // Only include PMJVK scheme projects
        const pmjvkScheme = await db.projectSchemes.findOne({
          where: {
            [db.Sequelize.Op.or]: [
              { name: 'PMJVK' },
              { label: 'PMJVK' }
            ]
          }
        });
        if (pmjvkScheme) {
          where.projectSchemeId = pmjvkScheme.Id;
        }
      }
    }
  }

  // 4. Maximum eligibility amount / check with amount
  if (amount && !isNaN(parseFloat(amount))) {
    andConditions.push(
      db.sequelize.literal(
        // total_billed_amount is plain rupees, unlike centralSupport/
        // totalCentralUcReceived — divide by 100000 before comparing.
        `(${SQL_REMAINING_CENTRAL_UC}) >= CAST(${D(amount).toString()} AS NUMERIC)`
      )
    );
  } else if (shouldOnlyIncludeEligible) {
    // A project stays eligible as long as it has real remaining headroom:
    // UC received + already-billed (via SPARSH) + currently-held (reserved
    // for other pending bills) hasn't reached the central support cap.
    // NULL-safe on centralSupport only for the truly-unknown case (column
    // never populated) — a project with centralSupport explicitly 0 (no
    // sanctioned cost recorded at all, ~1.4k projects system-wide) can never
    // have positive headroom and is excluded just like an over-committed
    // one.
    //
    // Uses central_share_bill (central-only portion of the billed amount,
    // rupees, so ÷100000 before adding it in), not total_billed_amount —
    // total_billed_amount is the combined central+state gross total, and
    // comparing that against centralSupport (central-only) double-counts
    // the state's share against the central ceiling, making a project look
    // over-committed (and get excluded here) using money that was actually
    // the state's share. Matches what "Max eligible" itself computes
    // (SQL_REMAINING_CENTRAL_UC), instead of a project showing up as
    // selectable here while Max eligible is already ₹0 or negative, or
    // vice versa.
    andConditions.push(
      db.sequelize.literal(
        `("financialDetails"."centralSupport" IS NULL OR (${sqlNumeric(`COALESCE("financialDetails"."totalCentralUcReceived", 0)`)} + ${sqlRupeesToLakhs(`COALESCE("financialDetails"."central_share_bill", 0)`)} + ${sqlNumeric(`COALESCE("financialDetails"."held_amount_central", 0)`)}) < ${sqlNumeric(`"financialDetails"."centralSupport"`)})`
      )
    );
  }

  if (stateId) {
    where.stateId = { [db.Sequelize.Op.in]: [stateId] };
  }
  if (districtId) {
    where.districtId = { [db.Sequelize.Op.in]: [districtId] };
  }
  if (resolvedHideCgoProjects === true) {
    where.cgoId = null;
  } else if (resolvedHideNonCgoProjects === true) {
    where.cgoId = { [db.Sequelize.Op.ne]: null };
  } else if (resolvedCgoIds.length > 0) {
    where.cgoId = { [db.Sequelize.Op.in]: resolvedCgoIds };
  }
  if (sectorId) {
    where.sectorId = sectorId;
  }
  if (projectId) {
    where.Id = projectId;
  }
  if (resolvedIsPmjvk === true) {
    where.isPmjvk = 1;
  } else if (resolvedIsPmjvk === false) {
    where.isPmjvk = 0;
  }
  if (resolvedPqProjectTypeIds.length > 0) {
    where.pqProjectTypeId = { [Op.in]: resolvedPqProjectTypeIds };
  }
  if (approvalYear) {
    where.yearApproval = approvalYear;
  }
  if (resolvedProjectPhysicalStatus) {
    andConditions.push(buildPhysicalStatusLiteral(resolvedProjectPhysicalStatus));
  }
  if (resolvedHideActivePostSnaUcProjects === true) {
    where.hasActivePostSnaUc = false;
  }
  if (resolvedHideActiveUcReconciliationProjects === true) {
    where.hasActiveUcReconciliation = false;
  }
  if (resolvedHideActiveTenderReconciliationProjects === true) {
    where.hasActiveTenderReconciliation = false;
  }
  if (resolvedHideActiveQprDropsProjects === true) {
    where.hasActiveQprDrops = false;
  }
  if (resolvedHideActiveSparshBillsProjects === true) {
    where.hasActiveSparshBills = false;
  }
  // Post SNA page: centralSupport > totalUtilizedAgainstCenter, and no active workflow flags.
  if (resolvedPostSnaPage === true) {
    andConditions.push(
      db.sequelize.literal(`(${POST_SNA_HAS_REMAINING_CENTRAL_UC_SQL})`)
    );
    where.hasActivePostSnaUc = false;
    where.hasActiveUcReconciliation = false;
    where.hasActiveTenderReconciliation = false;
    where.hasActiveQprDrops = false;
    where.hasActiveSparshBills = false;
  }
  if (resolvedWhetherGirlsCentric === true) {
    where.whetherGirlsCentric = "Yes";
  } else if (resolvedWhetherGirlsCentric === false) {
    andConditions.push(
      db.sequelize.literal(
        `("projects"."whetherGirlsCentric" IS NULL OR "projects"."whetherGirlsCentric" <> 'Yes')`
      )
    );
  }

  if (resolvedMinCost != null) {
    andConditions.push(
      db.sequelize.literal(
        `COALESCE("financialDetails"."totalProjectCost", 0) >= ${resolvedMinCost}`
      )
    );
  }
  if (resolvedMaxCost != null) {
    andConditions.push(
      db.sequelize.literal(
        `COALESCE("financialDetails"."totalProjectCost", 0) <= ${resolvedMaxCost}`
      )
    );
  }
  if (resolvedCentralUcPending === true) {
    andConditions.push(db.sequelize.literal(LIST_BY_ROLE_CENTRAL_UC_PENDING_SQL));
  } else if (resolvedCentralUcPending === false) {
    andConditions.push(db.sequelize.literal(LIST_BY_ROLE_CENTRAL_UC_NOT_PENDING_SQL));
  }
  if (resolvedStateUcPending === true) {
    andConditions.push(db.sequelize.literal(LIST_BY_ROLE_STATE_UC_PENDING_SQL));
  } else if (resolvedStateUcPending === false) {
    andConditions.push(db.sequelize.literal(LIST_BY_ROLE_STATE_UC_NOT_PENDING_SQL));
  }

  const maxUnitCostFilterLiteral = buildMaxUnitCostFilterLiteral(
    resolvedIsGreaterThan150CrProject
  );
  if (maxUnitCostFilterLiteral) {
    andConditions.push(maxUnitCostFilterLiteral);
  }

  const majorInitiativeTypeIdsFilterLiteral = buildMajorInitiativeTypeIdsFilterLiteral(
    resolvedMajorInitiativeTypeIds
  );
  if (majorInitiativeTypeIdsFilterLiteral) {
    andConditions.push(majorInitiativeTypeIdsFilterLiteral);
  }

  if (shouldApplyRoleBasedListing) {
    await applyRoleBasedListingScope(where, actorId);
  }

  // only show approved projects (upstream fix) - support NULL for local DB
  andConditions.push(
    db.sequelize.literal(
      `("projects"."isDeleted" IS NULL or "projects"."isDeleted" = 0)`
    )
  );

  if (shouldOnlyIncludeGeoTagEligibleProjects) {
    andConditions.push(
      db.sequelize.literal(GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL)
    );
  }
  const baseAndConditions = [...andConditions];
  const listAndConditions = [...baseAndConditions];

  applyOfficerAssignmentFilter(
    listAndConditions,
    fieldOfficerAssigned,
    FIELD_OFFICER_ASSIGNED_EXISTS_SQL,
    FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );
  applyOfficerAssignmentFilter(
    listAndConditions,
    cgoFieldOfficerAssigned,
    CGO_FIELD_OFFICER_ASSIGNED_EXISTS_SQL,
    CGO_FIELD_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );
  applyOfficerAssignmentFilter(
    listAndConditions,
    stateOfficerAssigned,
    STATE_OFFICER_ASSIGNED_EXISTS_SQL,
    STATE_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );
  applyOfficerAssignmentFilter(
    listAndConditions,
    districtOfficerAssigned,
    DISTRICT_OFFICER_ASSIGNED_EXISTS_SQL,
    DISTRICT_OFFICER_NOT_ASSIGNED_EXISTS_SQL
  );

  const buildWhereFromConditions = (conditions) => {
    const result = { ...where };
    if (conditions.length > 0) {
      result[db.Sequelize.Op.and] = conditions;
    }
    return result;
  };

  const baseWhere = buildWhereFromConditions(baseAndConditions);
  const listWhere = buildWhereFromConditions(listAndConditions);
  const hasOfficerListFilters =
    isOfficerAssignmentFilterApplied(fieldOfficerAssigned) ||
    isOfficerAssignmentFilterApplied(cgoFieldOfficerAssigned) ||
    isOfficerAssignmentFilterApplied(stateOfficerAssigned) ||
    isOfficerAssignmentFilterApplied(districtOfficerAssigned);

  const hasFinancialFilters =
    shouldOnlyIncludeEligible ||
    (amount && !isNaN(parseFloat(amount))) ||
    resolvedMinCost != null ||
    resolvedMaxCost != null ||
    resolvedCentralUcPending !== null ||
    resolvedStateUcPending !== null;
  const requiresFinancialDetailsJoin =
    hasFinancialFilters ||
    resolvedPostSnaPage === true ||
    String(sortKey || "").trim() === "totalProjectCost";

  const listOrder = buildListByRoleOrderClause(sortKey, sortOrder);

  let eligibleUnitInclude = [];

  const listIncludes = [
    ...eligibleUnitInclude,
    {
      model: db.districts,
      as: "district",
      attributes: ["name", "stateId"],
      required: !!stateName,
      include: [
        {
          model: db.states,
          as: "state",
          attributes: ["name"],
          required: !!stateName,
          where: stateName ? {
            name: {
              [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`
            }
          } : undefined
        },
      ],
    },
    {
      model: db.refStatuses,
      as: 'refStatus',
      required: true,
      where: { name: 'APPROVED' },
      attributes: []
    },
    {
      model: db.pqProjectTypes,
      as: "pqProjectType",
      attributes: ["name"],
      required: false,
    },
    {
      model: db.financialYears,
      as: "approvalFinancialYear",
      attributes: ["value"],
    },
    {
      model: db.sectors,
      as: "sector",
      attributes: ["name"],
    },
    {
      model: db.cgos,
      as: "cgo",
      attributes: ["Id", "name"],
      required: false,
    },
    {
      model: db.projectFinancialDetails,
      as: "financialDetails",
      attributes: ["centralSupport", "stateSupport", "totalCentralUcReceived", "totalStateUcReceived", "central_share_bill", "totalProjectCost", "held_amount", "held_amount_central"],
      required: requiresFinancialDetailsJoin,
    },
    {
      model: db.sharingRatios,
      as: "sharingRatio",
      attributes: ["central_share", "state_share"],
      required: false,
    },
  ];

  if (shouldOnlySelectIds && !isExport) {
    const idQuery = {
      attributes: ["Id"],
      where: listWhere,
      include: listIncludes,
      order: listOrder,
      distinct: true,
      raw: true,
    };
    if (shouldFetchAllMatchingIds) {
      const rows = await projects.findAll(idQuery);
      const result = {
        data: rows.map((row) => row.Id),
        page: 1,
        limit: rows.length,
        total: rows.length,
        totalPages: rows.length > 0 ? 1 : 0,
      };
      if (bypassCache !== "true") {
        await redisService.set(cacheKey, result, 3600);
      }
      return result;
    }
    idQuery.limit = limitNum;
    idQuery.offset = offset;
    const { count, rows } = await projects.findAndCountAll(idQuery);
    const result = {
      data: rows.map((row) => row.Id),
      page: pageNum,
      limit: limitNum,
      total: count,
      totalPages: Math.ceil(count / limitNum),
    };
    if (bypassCache !== "true") {
      await redisService.set(cacheKey, result, 3600);
    }
    return result;
  }

  const listQueryAttributes = [
    "Id",
    "projectUniqueId",
    "projectName",
    "stateId",
    "cgoId",
    "sharingRatioId",
    "nUnits",
    "unit_cost",
    "updatedAt",
    "unitsCompleted",
    "unitsFunctional",
    "droppedUnitsNumber",
    "blockTownName",
    "stateName",
    "districtName",
    "infrastructureType",
    "isPmjvk",
    "hasActivePostSnaUc",
    "hasActiveUcReconciliation",
    "hasActiveTenderReconciliation",
    "hasActiveQprDrops",
    "hasActiveSparshBills",
    [
      db.sequelize.literal(SQL_REMAINING_CENTRAL_UC),
      "maxEligibleAmt",
    ],
    [db.sequelize.literal(MAX_UNIT_COST_SQL), "maxUnitCost"],
    [
      db.sequelize.literal(
        `(SELECT pud."blockId" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
      ),
      "blockId",
    ],
    [
      db.sequelize.literal(
        `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
      ),
      "blockName",
    ],
  ];

  if (isExport) {
    const exportAttributes = [
      "Id",
      "projectUniqueId",
      "legacyId",
      "projectName",
      "nUnits",
      "unit_cost",
      "blockTownName",
      "stateName",
      "districtName",
      "ec_number",
      "ecNumber",
      "ec_meeting_date",
      "asDate",
    ];
    const exportIncludes = [
      // CGO name (shown as State / UT for CGO projects) and the block's district
      // (newer districts carved out of the project's district), as on the old portal.
      {
        model: db.cgos,
        as: "cgo",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["Id"],
        required: false,
        include: [
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
            required: false,
          },
        ],
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: !!stateName,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: !!stateName,
            where: stateName
              ? {
                  name: {
                    [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`,
                  },
                }
              : undefined,
          },
        ],
      },
      {
        model: db.refStatuses,
        as: "refStatus",
        required: true,
        where: { name: "APPROVED" },
        attributes: [],
      },
      {
        model: db.pqProjectTypes,
        as: "pqProjectType",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projectTypes,
        as: "projectType",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projectSubTypes,
        as: "projectSubType",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
        required: false,
      },
      {
        model: db.sectors,
        as: "sector",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [
          "totalProjectCost",
          "centralSupport",
          "stateSupport",
          "total_central_release",
          "total_state_release",
          "totalCentralUcReceived",
          "total_central_expenditure",
          "central_share_bill",
        ],
        required: requiresFinancialDetailsJoin,
      },
      {
        model: db.sharingRatios,
        as: "sharingRatio",
        attributes: ["central_share", "state_share"],
        required: false,
      },
    ];

    const exportQuery = {
      attributes: exportAttributes,
      where: listWhere,
      include: exportIncludes,
      order: listOrder,
      subQuery: false,
      // Plain rows: the export only reads values, and ~20k full model instances (with their
      // includes) were a large part of the memory that crashed the pod on a full export
      raw: true,
      nest: true,
    };
    if (limitNum != null) {
      exportQuery.limit = limitNum;
      exportQuery.offset = offset;
    }
    const exportRows = await projects.findAll(exportQuery);
    const exportProjectIds = exportRows.map((project) => project.Id);
    const [exportUnitStatsByProjectId, exportUcShareByProjectId, exportLegacyExpenditureByProjectId] =
      await Promise.all([
        resolvedUcPage
          ? Promise.resolve(new Map())
          : getProjectUnitStatsForExportByProjectId(exportProjectIds),
        getUcShareSummariesByProjectId(exportProjectIds),
        resolvedUcPage
          ? Promise.resolve(new Map())
          : getLegacyCentralExpenditureByProjectId(exportRows),
        fillBlankProjectNamesFromFirstUnit(exportRows),
      ]);
    const projectExportRows = buildProjectListByRoleExportRows(
      exportRows,
      exportUnitStatsByProjectId,
      exportUcShareByProjectId,
      exportLegacyExpenditureByProjectId
    );
    // UC-page export keeps project-only columns; SNA state/CGO footer is for full export.
    const snaSummaryRows = resolvedUcPage
      ? []
      : await buildSnaReleaseSummaryExportRows({
          financialYearId: approvalYear || null,
          stateId: stateId || null,
          cgoIds: resolvedCgoIds,
          hideCgoProjects: resolvedHideCgoProjects === true,
          hideNonCgoProjects: resolvedHideNonCgoProjects === true,
          startSno: projectExportRows.length + 1,
        });
    const exportPayload = await generateProjectListByRoleExport(
      [...projectExportRows, ...snaSummaryRows],
      exportFormat,
      { ucPage: resolvedUcPage }
    );
    return {
      isExport: true,
      buffer: exportPayload.buffer,
      contentType: exportPayload.contentType,
      fileName: exportPayload.fileName,
    };
  }

  const [
    { count, rows },
    matchingProjectRows,
    officerAssignmentCountsFromParallel,
  ] = await Promise.all([
    projects.findAndCountAll({
      attributes: listQueryAttributes,
      where: listWhere,
      include: listIncludes,
      order: listOrder,
      limit: limitNum,
      offset,
      distinct: true,
    }),
    projects.findAll({
      attributes: ["Id", "nUnits", "typeString"],
      where: listWhere,
      include: listIncludes,
      distinct: true,
      col: "projects.Id",
      raw: true,
    }),
    hasOfficerListFilters
      ? getOfficerAssignmentProjectCounts(baseWhere, listIncludes)
      : Promise.resolve(null),
  ]);

  const officerAssignmentCounts = hasOfficerListFilters
    ? officerAssignmentCountsFromParallel
    : await getOfficerAssignmentProjectCounts(baseWhere, listIncludes, {
        projectIds: matchingProjectRows.map((row) => row.Id),
      });

  let totalUnitCount = 0;
  let totalDroppedUnits = 0;
  let totalCompletedUnits = 0;
  let totalGeoTaggedUnits = 0;
  let totalNigraniUnits = 0;
  let totalNigraniDroppedUnits = 0;

  const matchingProjectIds = matchingProjectRows.map((row) => row.Id);
  const centralProjectCount = matchingProjectRows.filter((row) =>
    isCentralTypeString(row.typeString)
  ).length;

  let totalCostSum = 0;
  let totalCentralUcReceivedSum = 0;
  let totalStateUcReceivedSum = 0;
  let averageFinancialProgress = 0;
  let averagePhysicalProgress = 0;
  if (matchingProjectIds.length > 0) {
    const financialAgg = await db.projectFinancialDetails.findOne({
      attributes: [
        [db.sequelize.fn("SUM", db.sequelize.col("totalProjectCost")), "totalProjectCostSum"],
        [
          db.sequelize.fn("SUM", db.sequelize.col("totalCentralUcReceived")),
          "totalCentralUcReceivedSum",
        ],
        [db.sequelize.fn("SUM", db.sequelize.col("totalStateUcReceived")), "totalStateUcReceivedSum"],
      ],
      where: { projectId: { [Op.in]: matchingProjectIds } },
      raw: true,
    });
    totalCostSum = Number(financialAgg?.totalProjectCostSum || 0);
    totalCentralUcReceivedSum = Number(financialAgg?.totalCentralUcReceivedSum || 0);
    totalStateUcReceivedSum = Number(financialAgg?.totalStateUcReceivedSum || 0);

    const [matchingUcShareByProjectId, unitStatsForAverages] = await Promise.all([
      getUcShareSummariesByProjectId(matchingProjectIds),
      getProjectUnitStatsForExportByProjectId(matchingProjectIds),
    ]);
    const countedProjectIds = new Set();
    let financialProgressSum = D(0);
    let physicalProgressSum = D(0);
    for (const row of matchingProjectRows) {
      if (countedProjectIds.has(row.Id)) continue;
      countedProjectIds.add(row.Id);
      const summary = matchingUcShareByProjectId.get(row.Id);
      financialProgressSum = add(
        financialProgressSum,
        computeListByRoleFinancialProgressPercent(
          summary?.totalShareAgainstCenter,
          summary?.totalUtilizedAgainstCenter
        )
      );
      const stats = unitStatsForAverages.get(row.Id);
      physicalProgressSum = add(
        physicalProgressSum,
        computeListByRolePhysicalProgressPercent(
          stats?.totalCompletedUnits || 0,
          max(0, sub(row.nUnits, stats?.totalDroppedUnits || 0))
        )
      );
    }
    if (countedProjectIds.size > 0) {
      averageFinancialProgress = toTruncatedNumber(
        div(financialProgressSum, countedProjectIds.size)
      );
      averagePhysicalProgress = toTruncatedNumber(
        div(physicalProgressSum, countedProjectIds.size)
      );
    }

    const unitAgg = await db.projectUnitDetails.findOne({
      attributes: [
        [
          db.sequelize.fn(
            "SUM",
            db.sequelize.literal(
              'COALESCE("noOfUnitsCompleted", 0) + COALESCE("noOfUnitsCompletedNotFunctional", 0) + COALESCE("noOfUnitsFunctional", 0)'
            )
          ),
          "totalCompletedUnits",
        ],
        [db.sequelize.fn("SUM", db.sequelize.col("droppedUnit")), "totalDroppedUnits"],
        [db.sequelize.fn("COUNT", db.sequelize.col("Id")), "totalNigraniUnits"],
      ],
      where: {
        projectId: { [Op.in]: matchingProjectIds },
        ...ACTIVE_UNIT_DETAIL_WHERE,
        ...(shouldOnlyIncludeGeoTagEligibleProjects ? { isNigrani: 1 } : {}),
      },
      raw: true,
    });
    totalCompletedUnits = Number(unitAgg?.totalCompletedUnits || 0);
    totalDroppedUnits = Number(unitAgg?.totalDroppedUnits || 0);
    if (shouldOnlyIncludeGeoTagEligibleProjects) {
      // Match dashboard isNigrani=true totalProjects: COUNT of active Nigrani units
      // (not projects.nUnits − droppedUnit).
      totalUnitCount = Number(unitAgg?.totalNigraniUnits || 0);
    } else {
      totalUnitCount = matchingProjectRows.reduce(
        (sum, row) => sum + Number(row.nUnits || 0),
        0
      );
    }

    const nigraniAgg = await db.projectUnitDetails.findOne({
      attributes: [
        [db.sequelize.fn("COUNT", db.sequelize.col("Id")), "totalNigraniUnits"],
        [
          db.sequelize.fn(
            "COUNT",
            db.sequelize.literal('CASE WHEN "droppedUnit" > 0 THEN 1 END')
          ),
          "totalNigraniDroppedUnits",
        ],
      ],
      where: {
        projectId: { [Op.in]: matchingProjectIds },
        isNigrani: 1,
        ...ACTIVE_UNIT_DETAIL_WHERE,
      },
      raw: true,
    });
    totalNigraniUnits = Number(nigraniAgg?.totalNigraniUnits || 0);
    totalNigraniDroppedUnits = Number(nigraniAgg?.totalNigraniDroppedUnits || 0);
  }

  const totalNigraniEffectiveUnits = Math.max(
    0,
    totalNigraniUnits - totalNigraniDroppedUnits
  );

  const totalEffectiveUnits = shouldOnlyIncludeGeoTagEligibleProjects
    ? totalUnitCount
    : Math.max(0, totalUnitCount - totalDroppedUnits);

  if (matchingProjectIds.length > 0) {
    const eligibleUnitWhere = {
      projectId: {
        [Op.in]: matchingProjectIds,
      },
      ...(shouldOnlyIncludeGeoTagEligibleProjects ? { isNigrani: 1 } : {}),
      [Op.or]: [
        {
          [Op.and]: [
            { isDeleted: { [Op.or]: [0, null] } },
            ...(shouldOnlyIncludeGeoTagEligibleProjects
              ? []
              : [{ droppedUnit: { [Op.or]: [0, null] } }]),
          ],
        },
      ],
    };

    totalGeoTaggedUnits = await db.projectUnitDetails.count({
      where: shouldOnlyIncludeGeoTagEligibleProjects
        ? {
            projectId: { [Op.in]: matchingProjectIds },
            isNigrani: 1,
            isGeotagged: 1,
            ...ACTIVE_UNIT_DETAIL_WHERE,
          }
        : {
            ...eligibleUnitWhere,
            lat: { [Op.ne]: null },
            lng: { [Op.ne]: null },
          },
    });
  }

  const pageProjectIds = rows.map((project) => project.Id);
  const [
    geoTaggedUnitsByProjectId,
    unitStatsByProjectId,
    validationStatusesByProjectId,
    ucShareByProjectId,
    majorInitiativeTypesByProjectId,
  ] = await Promise.all([
    getFirstGeoTaggedUnitsByProjectId(pageProjectIds),
    getProjectUnitStatsByProjectId(pageProjectIds),
    getProjectValidationStatuses(pageProjectIds),
    getUcShareSummariesByProjectId(pageProjectIds),
    getMajorInitiativeTypesByProjectId(pageProjectIds),
  ]);

  let assignmentsByProjectId = null;
  if (shouldIncludeAssignments) {
    const projectIds = rows.map((project) => project.Id);
    const assignmentGroups =
      projectIds.length > 0 ? await getProjectAssignments(projectIds) : [];
    assignmentsByProjectId = new Map(
      assignmentGroups.map(({ projectId, assignments }) => [projectId, assignments])
    );
  }

  // Transform to flat structure for backward compatibility
  const stateSharingRatios = await db.sharingRatios.findAll({
    where: { state_id: { [db.Sequelize.Op.ne]: null } }
  });
  const stateSRMap = new Map();
  for (const sr of stateSharingRatios) {
    stateSRMap.set(sr.state_id, sr);
  }

  const data = rows.map((project) => {
    const centralShare = D(project.financialDetails?.centralSupport);
    const stateShare = D(project.financialDetails?.stateSupport);

    let sr = project.sharingRatio;
    if (!sr && project.stateId) {
      sr = stateSRMap.get(project.stateId);
    }
    const sharingRatioStr = formatProjectSharingRatio(sr);

    const totalUnits = toNumber(project.nUnits);
    const unitStats = unitStatsByProjectId.get(project.Id) || {
      totalDroppedUnits: 0,
      totalCompletedUnits: 0,
      totalFunctionalUnits: 0,
      totalGeoTaggedUnits: 0,
    };
    const totalDroppedUnitsForProject = unitStats.totalDroppedUnits;
    const totalCompletedUnitsForProject = unitStats.totalCompletedUnits;
    const totalFunctionalUnitsForProject = unitStats.totalFunctionalUnits;
    const totalWipUnitsForProject = unitStats.totalWipUnits;
    const totalAttachedUnitsForProject = unitStats.unitsWithAttachments;

    // maxEligibleAmt (from SQL_REMAINING_CENTRAL_UC) is central-only, so the
    // held-amount subtracted from it here must be central-only too —
    // held_amount is the bill's full gross central+state held amount and
    // would double-count the state's share against the central ceiling.
    // heldAmt (gross) is kept separately below for the "Amount on Hold"
    // display field, which should show the bill's real full reserved
    // amount, not just its central slice.
    const heldAmtCentral = D(project.financialDetails?.held_amount_central);
    const heldAmt = D(project.financialDetails?.held_amount);
    const maxEligibleAmt = toNumber(max(0, sub(project.getDataValue("maxEligibleAmt"), heldAmtCentral)));
    const totalProjectCost = toNumber(project.financialDetails?.totalProjectCost);
    const totalEffectiveUnitsForProject = toNumber(max(0, sub(totalUnits, totalDroppedUnitsForProject)));
    const ucShare = ucShareByProjectId.get(project.Id) || {
      totalUcAgainstCenter: 0,
      totalUcAgainstState: 0,
      totalBillAmountAgainstCenter: 0,
      totalBillAmountAgainstState: 0,
      totalUtilizedAgainstCenter: 0,
      totalUtilizedAgainstState: 0,
    };
    const totalUtilizedAgainstCenter = ucShare.totalUtilizedAgainstCenter;
    const totalUtilizedAgainstState = ucShare.totalUtilizedAgainstState;
    const utilizationPercentage = computeListByRoleFinancialProgressPercent(
      centralShare,
      totalUtilizedAgainstCenter
    );
    const financialProgress = utilizationPercentage;
    const stateFinancialProgress = computeListByRoleStateFinancialProgressPercent(
      stateShare,
      totalUtilizedAgainstState
    );

    const item = {
      Id: project.Id,
      projectName: project.projectName,
      stateName: project.district?.state?.name || null,
      districtName: project.district?.name || null,
      yearOfApproval: project.approvalFinancialYear?.value || null,
      blockId: project.getDataValue("blockId") || null,
      blockName: project.getDataValue("blockName"),
      projectUniqueId: project.projectUniqueId,
      unit_cost: toNumberOrNull(project.unit_cost),
      maxEligibleAmt,
      // In lakhs, matching centralShare/stateShare's convention — the
      // frontend's AllocateProjectModal multiplies by 100000 for display.
      // maxEligibleAmt above already has this subtracted out.
      // heldAmount = the bill's full gross (central+state) reserved amount;
      // heldAmountCentral = its central-only slice, which is what actually
      // reduces maxEligibleAmt (state's share doesn't count against the
      // central ceiling). The UI shows heldAmountCentral as "Amount on Hold"
      // so the figure lines up with how much maxEligibleAmt actually dropped.
      heldAmount: toNumber(heldAmt),
      heldAmountCentral: toNumber(heldAmtCentral),
      totalProjectCost,
      utilizationPercentage,
      financialProgress,
      stateFinancialProgress,
      totalUtilizedAgainstCenter,
      totalUtilizedAgainstState,
      physicalProgress: computeListByRolePhysicalProgressPercent(
        totalCompletedUnitsForProject,
        totalEffectiveUnitsForProject
      ),
      sectorName: project?.sector?.name || null,
      cgoId: project.cgoId || project.cgo?.Id || null,
      cgo: project.cgo
        ? { Id: project.cgo.Id, name: project.cgo.name }
        : null,
      pqProjectTypeName: project.pqProjectType?.name || null,
      hasActivePostSnaUc: Boolean(project.hasActivePostSnaUc),
      hasActiveUcReconciliation: Boolean(project.hasActiveUcReconciliation),
      hasActiveTenderReconciliation: Boolean(project.hasActiveTenderReconciliation),
      hasActiveQprDrops: Boolean(project.hasActiveQprDrops),
      hasActiveSparshBills: Boolean(project.hasActiveSparshBills),
      totalUnits,
      totalDroppedUnits: totalDroppedUnitsForProject,
      totalCompletedUnits: totalCompletedUnitsForProject,
      totalWipUnits: totalWipUnitsForProject,
      totalGeoTaggedUnits: unitStats.totalGeoTaggedUnits,
      totalEffectiveUnits: totalEffectiveUnitsForProject,
      projectPhysicalStatus: getProjectPhysicalStatus({
        totalUnits,
        totalEffectiveUnits: totalEffectiveUnitsForProject,
        totalFunctionalUnits: totalFunctionalUnitsForProject,
        totalCompletedUnits: totalCompletedUnitsForProject,
        totalWipUnits: totalWipUnitsForProject,
        totalAttachedUnits: totalAttachedUnitsForProject,
      }),
      sharingRatio: sharingRatioStr,
      centralShare,
      stateShare,
      totalUcAgainstCenter: ucShare.totalUcAgainstCenter,
      totalUcAgainstState: ucShare.totalUcAgainstState,
      totalBillAmountAgainstCenter: ucShare.totalBillAmountAgainstCenter,
      totalBillAmountAgainstState: ucShare.totalBillAmountAgainstState,
      majorInitiativeTypes: majorInitiativeTypesByProjectId.get(project.Id) || [],
      ...buildMaxUnitCostFields(
        toNumberOrNull(project.getDataValue("maxUnitCost"))
      ),
      updatedAt: project.updatedAt || null,
      lastActivityAt: formatExportDateTime(project.updatedAt)
    };

    const geoTaggedUnit = geoTaggedUnitsByProjectId.get(project.Id);
    item.isAnyUnitGeoTagged = !!geoTaggedUnit;
    item.firstGeoTaggedUnit = geoTaggedUnit
      ? {
          Id: geoTaggedUnit.Id,
          unitId: geoTaggedUnit.unitId,
          unitCode: geoTaggedUnit.unitCode,
          lat: geoTaggedUnit.lat,
          lng: geoTaggedUnit.lng,
        }
      : null;

    if (shouldIncludeAssignments) {
      item.assignments = assignmentsByProjectId.get(project.Id) || [];
    }

    const validationStatus =
      validationStatusesByProjectId.get(project.Id) || emptyValidationStatus();

    item.validationDetails = buildNigraniValidationDetails(project, validationStatus, {
      totalCompletedUnits: totalCompletedUnitsForProject,
      totalEffectiveUnits: totalEffectiveUnitsForProject,
    });

    return item;
  });
  let totalProjects = count;

if (shouldOnlyIncludeGeoTagEligibleProjects) {
  totalProjects = await db.projectUnitDetails.count({
    distinct: true,
    col: "projectId",
    include: [
      {
        model: db.projects,
        as: "project",
        required: true,
        where: {
          Id: {
            [Op.in]: matchingProjectIds,
          },
        },
      },
    ],
    where: {
      isNigrani: 1,
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
  });
}

  // When onlyIncludeEligibleAmtProjects=true wipes a specific search down to
  // zero results, "no results found" alone doesn't tell the user whether
  // their project genuinely doesn't exist in this scope, or exists but was
  // filtered out for having no remaining central headroom (a state they'd
  // otherwise have to go dig up via a separate financial-info lookup). Only
  // runs on this narrow, already-rare path (an explicit search that came up
  // empty under the eligible-only filter) — a normal successful search never
  // pays for this extra query.
  let searchDiagnostic = null;
  if (shouldOnlyIncludeEligible && totalProjects === 0 && searchPattern) {
    const diagWhere = {
      [db.Sequelize.Op.or]: [
        { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
        { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } },
      ],
    };
    if (stateId) diagWhere.stateId = { [db.Sequelize.Op.in]: [stateId] };
    if (districtId) diagWhere.districtId = { [db.Sequelize.Op.in]: [districtId] };

    const diagProjects = await db.projects.findAll({
      where: diagWhere,
      attributes: ["Id", "projectUniqueId", "projectName"],
      include: [{ model: db.projectFinancialDetails, as: "financialDetails" }],
      limit: 5,
    });

    if (diagProjects.length === 0) {
      searchDiagnostic = {
        reason: "not_found",
        message: `No project matching "${search}" was found in this state/district scope.`,
      };
    } else {
      searchDiagnostic = {
        reason: "not_eligible",
        message: `${diagProjects.length} project(s) matched "${search}" but ${diagProjects.length > 1 ? "were" : "was"} excluded because ${diagProjects.length > 1 ? "they have" : "it has"} no remaining central eligibility (or another active filter). Details below.`,
        projects: diagProjects.map((p) => {
          const fin = p.financialDetails;
          const centralSupportLakhs = D(fin?.centralSupport);
          const ucReceivedLakhs = D(fin?.totalCentralUcReceived);
          const centralBilledLakhs = rupeesToLakhs(fin?.central_share_bill);
          const heldCentralLakhs = D(fin?.held_amount_central);
          const remainingLakhs = sub(
            centralSupportLakhs,
            add(ucReceivedLakhs, centralBilledLakhs, heldCentralLakhs)
          );
          const remainingRupees = toNumber(mul(remainingLakhs, 100000));
          const hasCentralSupport = fin?.centralSupport != null;
          return {
            projectUniqueId: p.projectUniqueId,
            projectName: p.projectName,
            centralSupportRupees: hasCentralSupport ? toNumber(mul(centralSupportLakhs, 100000)) : null,
            committedRupees: toNumber(mul(add(ucReceivedLakhs, centralBilledLakhs, heldCentralLakhs), 100000)),
            remainingEligibleAmtRupees: hasCentralSupport ? remainingRupees : null,
            message: !hasCentralSupport
              ? "Central Support is not set for this project — it can never show remaining eligibility until it is."
              : remainingRupees <= 0
                ? `This project's central commitments (UC received + billed + held) already exceed its Central Support ceiling by ₹${Math.abs(remainingRupees).toFixed(2)}.`
                : `This project shows ₹${remainingRupees.toFixed(2)} of remaining central eligibility — if it's still excluded, another active filter (cost range, sector, UC-pending, etc.) is likely responsible.`,
          };
        }),
      };
    }
  }

  const result = {
    data,
    page: pageNum,
    limit: limitNum,
    total: totalProjects,
    totalPages: Math.ceil(totalProjects / limitNum),
    totalUnitCount,
    totalDroppedUnits,
    totalCompletedUnits,
    totalGeoTaggedUnits,
    totalEffectiveUnits,
    totalNigraniUnits,
    totalNigraniDroppedUnits,
    totalNigraniEffectiveUnits,
    totalCostSum,
    totalProjectCostSum: totalCostSum,
    totalCentralUcReceivedSum,
    totalStateUcReceivedSum,
    centralProjectCount,
    averagePhysicalProgress,
    averageFinancialProgress,
    ...officerAssignmentCounts,
    ...(searchDiagnostic ? { searchDiagnostic } : {}),
  };
  await redisService.set(cacheKey, result, 3600);
  return result;
};

const DMWO_COST_FILTER_THRESHOLDS = [500, 300, 100, 50];

/**
 * Pick the highest DMWO minUnitCost tier that still has units under role scope
 * (before optional list filters like isPmjvk / hideCgoUnits / search / page).
 */
const resolveDmwoCostFilterMinUnitCost = async ({
  actorId = null,
  shouldApplyRoleBasedListing = false,
  isCpoScoped = false,
  cpoProjectIds,
} = {}) => {
  const projectConditions = [
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ];

  if (shouldApplyRoleBasedListing) {
    const roleScopeWhere = {};
    await applyRoleBasedListingScope(roleScopeWhere, actorId);
    if (Object.keys(roleScopeWhere).length > 0) {
      projectConditions.push(roleScopeWhere);
    }
  }

  if (isCpoScoped) {
    projectConditions.push(
      db.sequelize.literal(
        buildCpoAssignedProjectFilterSql('"project"."Id"', cpoProjectIds)
      )
    );
  }

  const projectWhere =
    projectConditions.length === 1
      ? projectConditions[0]
      : { [Op.and]: projectConditions };

  const highestCostUnit = await db.projectUnitDetails.findOne({
    attributes: ["unitCost"],
    where: {
      [Op.and]: [
        { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
        { [Op.or]: [{ droppedUnit: null }, { droppedUnit: 0 }] },
        { unitCost: { [Op.ne]: null } },
      ],
    },
    include: [
      {
        model: db.projects,
        as: "project",
        required: true,
        attributes: [],
        where: projectWhere,
        include: [
          {
            model: db.refStatuses,
            as: "refStatus",
            required: true,
            where: { name: "APPROVED" },
            attributes: [],
          },
        ],
      },
    ],
    order: [["unitCost", "DESC"]],
    subQuery: false,
  });

  const maxUnitCost = toNumberOrNull(highestCostUnit?.unitCost);
  if (maxUnitCost == null) {
    return DMWO_COST_FILTER_THRESHOLDS[DMWO_COST_FILTER_THRESHOLDS.length - 1];
  }

  for (const threshold of DMWO_COST_FILTER_THRESHOLDS) {
    if (maxUnitCost >= threshold) return threshold;
  }

  return DMWO_COST_FILTER_THRESHOLDS[DMWO_COST_FILTER_THRESHOLDS.length - 1];
};

const toDashboardUnitCount = (value) => Math.round(Number(value) || 0);

/** Same remaining-unit rule as pmjvk-dashboard-summary unitsApproved. */
const dashboardApprovedUnitsForProject = (nUnits, droppedUnits) => {
  const sanctioned = Number(nUnits) || 0;
  const dropped = Math.min(toDashboardUnitCount(sanctioned), toDashboardUnitCount(droppedUnits));
  return Math.max(sanctioned - dropped, 0);
};

const resolveDashboardYearApprovalIds = async ({ isPmjvk, approvalYear }) => {
  if (approvalYear) return null;
  const yearWhere =
    isPmjvk === false
      ? { value: { [Op.lte]: "2017-18" } }
      : { value: { [Op.gte]: "2018-19" } };
  const years = await db.financialYears.findAll({
    where: yearWhere,
    attributes: ["Id"],
    raw: true,
  });
  return years.map((year) => year.Id);
};

const sumDashboardApprovedUnits = async ({
  projectWhere,
  projectIds = null,
  excludeToBeDroppedUnits = false,
} = {}) => {
  const whereParts = [];
  if (
    projectWhere &&
    (Object.keys(projectWhere).length > 0 ||
      Object.getOwnPropertySymbols(projectWhere).length > 0)
  ) {
    whereParts.push(projectWhere);
  }
  if (Array.isArray(projectIds)) {
    if (projectIds.length === 0) return 0;
    whereParts.push({ Id: { [Op.in]: projectIds } });
  }
  const where =
    whereParts.length === 0
      ? {}
      : whereParts.length === 1
        ? whereParts[0]
        : { [Op.and]: whereParts };

  const projects = await db.projects.findAll({
    attributes: ["Id", "nUnits"],
    where,
    include: [
      {
        model: db.refStatuses,
        as: "refStatus",
        required: true,
        where: { name: "APPROVED" },
        attributes: [],
      },
    ],
    raw: true,
  });
  if (projects.length === 0) return 0;

  const ids = projects.map((project) => project.Id);
  const unitRows = await db.projectUnitDetails.findAll({
    attributes: [
      "projectId",
      [
        db.sequelize.fn(
          "SUM",
          db.sequelize.fn("COALESCE", db.sequelize.col("droppedUnit"), 0)
        ),
        "droppedUnits",
      ],
      [
        db.sequelize.fn(
          "SUM",
          db.sequelize.fn("COALESCE", db.sequelize.col("noOfUnitsTobedropped"), 0)
        ),
        "tbdUnits",
      ],
    ],
    where: {
      projectId: { [Op.in]: ids },
      [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
    },
    group: ["projectId"],
    raw: true,
  });
  const unitsByProjectId = new Map(
    unitRows.map((row) => [
      row.projectId,
      {
        droppedUnits: Number(row.droppedUnits) || 0,
        tbdUnits: Number(row.tbdUnits) || 0,
      },
    ])
  );

  let total = 0;
  for (const project of projects) {
    const unitCounts = unitsByProjectId.get(project.Id) || {
      droppedUnits: 0,
      tbdUnits: 0,
    };
    const nUnits = excludeToBeDroppedUnits
      ? Math.max(0, toDashboardUnitCount(project.nUnits) - toDashboardUnitCount(unitCounts.tbdUnits))
      : project.nUnits;
    total += dashboardApprovedUnitsForProject(nUnits, unitCounts.droppedUnits);
  }
  return total;
};

const stripIncludeAttributes = (include) => {
  if (!include) return include;
  if (Array.isArray(include)) return include.map(stripIncludeAttributes);
  return {
    ...include,
    attributes: [],
    ...(include.include
      ? { include: stripIncludeAttributes(include.include) }
      : {}),
  };
};

const listMatchingProjectIdsForUnits = async (unitWhere, projectInclude) => {
  const rows = await db.projectUnitDetails.findAll({
    attributes: [[db.sequelize.col("project.Id"), "projectId"]],
    where: unitWhere,
    include: [stripIncludeAttributes({ ...projectInclude, attributes: [] })],
    group: ["project.Id"],
    raw: true,
    subQuery: false,
  });
  return [...new Set(rows.map((row) => row.projectId).filter(Boolean))];
};

const getUnitsListByRole = async (
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  districtId = null,
  billDate = null,
  amount = null,
  bypassCache = "false",
  roleBasedListing = "false",
  actorId = null,
  onlyIncludeGeoTagEligibleProjects = "false",
  sectorId = null,
  projectId = null,
  minCost = null,
  maxCost = null,
  minUnitCost = null,
  maxUnitCost = null,
  centralUcPending = null,
  stateUcPending = null,
  whetherGirlsCentric = null,
  isPmjvk = null,
  isEligibleForGeotagging = null,
  isNigrani = null,
  pqProjectTypeId = null,
  approvalYear = null,
  projectPhysicalStatus = null,
  sortKey = null,
  sortOrder = null,
  onlySelectIds = "false",
  fetchAllMatchingIds = "false",
  hideNonInfraProjects = "false",
  exportFlag = "false",
  exportFormat = "excel",
  cgoId = null,
  isGeotagged = null,
  exportFollowsPagination = false,
  hideCgoUnits = null,
  hideNonCgoUnits = null,
  excludeUtUnits = null,
  excludeToBeDroppedUnits = null,
  isCpoScope = false,
  dmwoCostFilter = null,
  cpoProjectIds = null
) => {
  const isExport = String(exportFlag).toLowerCase() === "true";
  const isCpoScoped = isCpoScope === true;
  const shouldOnlySelectIds = isTruthyFlag(onlySelectIds);
  const shouldFetchAllMatchingIds = isTruthyFlag(fetchAllMatchingIds);
  const shouldApplyRoleBasedListing = roleBasedListing === "true";
  const shouldOnlyIncludeGeoTagEligibleProjects = onlyIncludeGeoTagEligibleProjects === "true";
  const shouldHideNonInfraProjects = hideNonInfraProjects === "true";
  const resolvedHideCgoUnits = parseBooleanQueryFilter(hideCgoUnits);
  const resolvedHideNonCgoUnits = parseBooleanQueryFilter(hideNonCgoUnits);
  const resolvedExcludeUtUnits = parseBooleanQueryFilter(excludeUtUnits);
  const resolvedExcludeToBeDroppedUnits = parseBooleanQueryFilter(excludeToBeDroppedUnits);
  const resolvedMinCost = normalizeProjectCostFilter(minCost);
  const resolvedMaxCost = normalizeProjectCostFilter(maxCost);
  const resolvedDmwoCostFilter = parseBooleanQueryFilter(dmwoCostFilter) === true;
  // dmwoCostFilter owns the min ladder; explicit minUnitCost is ignored when both are sent.
  const resolvedMinUnitCost = resolvedDmwoCostFilter
    ? await resolveDmwoCostFilterMinUnitCost({
        actorId,
        shouldApplyRoleBasedListing,
        isCpoScoped,
        cpoProjectIds,
      })
    : normalizeProjectCostFilter(minUnitCost);
  const resolvedMaxUnitCost = normalizeProjectCostFilter(maxUnitCost);
  const resolvedCentralUcPending = parseBooleanQueryFilter(centralUcPending);
  const resolvedStateUcPending = parseBooleanQueryFilter(stateUcPending);
  const resolvedWhetherGirlsCentric = parseBooleanQueryFilter(whetherGirlsCentric);
  const resolvedIsPmjvk = parseBooleanQueryFilter(isPmjvk);
  const resolvedIsEligibleForGeotagging = parseBooleanQueryFilter(isEligibleForGeotagging);
  const resolvedIsNigrani = parseBooleanQueryFilter(isNigrani);
  const resolvedIsGeotagged = parseBooleanQueryFilter(isGeotagged);
  const resolvedProjectPhysicalStatus = parseProjectPhysicalStatusFilter(projectPhysicalStatus);
  const resolvedPqProjectTypeIds = resolvePqProjectTypeIds(pqProjectTypeId);
  const resolvedCgoIds = parseCgoIdList(cgoId);
  const resolvedSectorIds = [...new Set(parseIdList(sectorId))].sort();

  if (resolvedMinCost != null && resolvedMaxCost != null && resolvedMinCost > resolvedMaxCost) {
    const error = new Error("Invalid cost filter. minCost cannot be greater than maxCost.");
    error.statusCode = 400;
    throw error;
  }

  if (resolvedMinUnitCost != null && resolvedMaxUnitCost != null && resolvedMinUnitCost > resolvedMaxUnitCost) {
    const error = new Error("Invalid unit cost filter. minUnitCost cannot be greater than maxUnitCost.");
    error.statusCode = 400;
    throw error;
  }

  const cacheKey = `pms:project:unitslistbyrole:v18:${search}:${page}:${limit}:${stateName || ""}:${stateId || ""}:${districtId || ""}:${resolvedCgoIds.join(",")}:${billDate || ""}:${roleBasedListing}:${actorId || ""}:${onlyIncludeGeoTagEligibleProjects ?? ""}:${resolvedSectorIds.join(",")}:${projectId || ""}:${minCost ?? ""}:${maxCost ?? ""}:${resolvedMinUnitCost ?? ""}:${maxUnitCost ?? ""}:${centralUcPending ?? ""}:${stateUcPending ?? ""}:${whetherGirlsCentric ?? ""}:${isPmjvk ?? ""}:${isEligibleForGeotagging ?? ""}:${isNigrani ?? ""}:${isGeotagged ?? ""}:${resolvedPqProjectTypeIds.join(",")}:${approvalYear || ""}:${projectPhysicalStatus || ""}:${sortKey || ""}:${sortOrder || ""}:${onlySelectIds}:${fetchAllMatchingIds}:${shouldHideNonInfraProjects}:${resolvedHideCgoUnits ?? ""}:${resolvedHideNonCgoUnits ?? ""}:${resolvedExcludeUtUnits ?? ""}:${resolvedExcludeToBeDroppedUnits ?? ""}:${isCpoScoped}:${resolvedDmwoCostFilter}:${Array.isArray(cpoProjectIds) ? cpoProjectIds.join(",") : ""}`;
  let cached = null;
  if (!isExport && bypassCache !== "true") {
    cached = await redisService.get(cacheKey);
  }
  if (cached) return cached;

  const withDmwoCostMeta = (result) => {
    if (resolvedDmwoCostFilter) {
      result.dmwoCostFilterMinUnitCost = resolvedMinUnitCost;
    }
    return result;
  };

  const pageNum = shouldFetchAllMatchingIds ? 1 : Math.max(1, parseInt(page, 10) || 1);
  const limitNum =
    shouldFetchAllMatchingIds || (isExport && exportFollowsPagination !== true)
      ? null
      : Math.max(1, parseInt(limit, 10) || 100);
  const offset = limitNum != null ? (pageNum - 1) * limitNum : null;
  const searchPattern = search ? `%${search.trim()}%` : null;
  // amount and onlyIncludeEligibleAmtProjects are ignored on this list.

  const projectListConditions = [];
  const financialDetailsConditions = [];

  if (billDate) {
    const dateParsed = new Date(billDate);
    if (!isNaN(dateParsed.getTime())) {
      const year = dateParsed.getFullYear();
      if (year >= 2026) {
        const pmjvkScheme = await db.projectSchemes.findOne({
          where: {
            [db.Sequelize.Op.or]: [{ name: "PMJVK" }, { label: "PMJVK" }],
          },
        });
        if (pmjvkScheme) {
          projectListConditions.push({ projectSchemeId: pmjvkScheme.Id });
        }
      }
    }
  }

  if (stateId) {
    projectListConditions.push({ stateId: { [db.Sequelize.Op.in]: [stateId] } });
  }
  if (districtId) {
    projectListConditions.push({ districtId: { [db.Sequelize.Op.in]: [districtId] } });
  }
  // Same semantics as list-by-role hideCgoProjects / hideNonCgoProjects.
  if (resolvedHideCgoUnits === true) {
    projectListConditions.push({ cgoId: null });
  } else if (resolvedHideNonCgoUnits === true) {
    projectListConditions.push({ cgoId: { [db.Sequelize.Op.ne]: null } });
  } else if (resolvedCgoIds.length > 0) {
    projectListConditions.push({ cgoId: { [db.Sequelize.Op.in]: resolvedCgoIds } });
  }
  if (resolvedSectorIds.length > 0) {
    projectListConditions.push({ sectorId: { [Op.in]: resolvedSectorIds } });
  }
  if (projectId) {
    const trimmedProjectId = String(projectId).trim();
    if (trimmedProjectId) {
      projectListConditions.push({
        [Op.or]: [{ Id: trimmedProjectId }, { projectUniqueId: trimmedProjectId }],
      });
    }
  }
  if (resolvedIsPmjvk === true) {
    projectListConditions.push({ isPmjvk: 1 });
  } else if (resolvedIsPmjvk === false) {
    projectListConditions.push({ isPmjvk: 0 });
  }
  if (resolvedPqProjectTypeIds.length > 0) {
    projectListConditions.push({ pqProjectTypeId: { [Op.in]: resolvedPqProjectTypeIds } });
  }
  if (approvalYear) {
    projectListConditions.push({ yearApproval: approvalYear });
  }
  if (resolvedProjectPhysicalStatus) {
    projectListConditions.push(buildPhysicalStatusLiteral(resolvedProjectPhysicalStatus));
  }
  if (resolvedWhetherGirlsCentric === true) {
    projectListConditions.push({ whetherGirlsCentric: "Yes" });
  } else if (resolvedWhetherGirlsCentric === false) {
    projectListConditions.push({
      [Op.or]: [
        { whetherGirlsCentric: null },
        { whetherGirlsCentric: { [Op.ne]: "Yes" } },
      ],
    });
  }

  if (isCpoScoped) {
    projectListConditions.push(
      db.sequelize.literal(
        buildCpoAssignedProjectFilterSql('"project"."Id"', cpoProjectIds)
      )
    );
  }

  if (resolvedMinCost != null) {
    financialDetailsConditions.push({ totalProjectCost: { [Op.gte]: resolvedMinCost } });
  }
  if (resolvedMaxCost != null) {
    financialDetailsConditions.push({ totalProjectCost: { [Op.lte]: resolvedMaxCost } });
  }
  if (resolvedCentralUcPending === true) {
    projectListConditions.push(
      db.sequelize.literal(ucShareComparedWithUtilizedSql("project", "center", true))
    );
  } else if (resolvedCentralUcPending === false) {
    projectListConditions.push(
      db.sequelize.literal(ucShareComparedWithUtilizedSql("project", "center", false))
    );
  }
  if (resolvedStateUcPending === true) {
    projectListConditions.push(
      db.sequelize.literal(ucShareComparedWithUtilizedSql("project", "state", true))
    );
  } else if (resolvedStateUcPending === false) {
    projectListConditions.push(
      db.sequelize.literal(ucShareComparedWithUtilizedSql("project", "state", false))
    );
  }

  const roleScopeWhere = {};
  if (shouldApplyRoleBasedListing) {
    await applyRoleBasedListingScope(roleScopeWhere, actorId);
    if (Object.keys(roleScopeWhere).length > 0) {
      projectListConditions.push(roleScopeWhere);
    }
  }

  projectListConditions.push({
    [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
  });

  const unitsListScopeWhere = {};
  if (stateId) unitsListScopeWhere.stateId = stateId;
  if (districtId) unitsListScopeWhere.districtId = districtId;
  if (shouldApplyRoleBasedListing) {
    await applyRoleBasedListingScope(unitsListScopeWhere, actorId);
  }

  let projectListWhere =
    projectListConditions.length === 0
      ? {}
      : projectListConditions.length === 1
        ? projectListConditions[0]
        : { [Op.and]: projectListConditions };

  if (shouldOnlyIncludeGeoTagEligibleProjects) {
    const nigraniProjectExists = db.sequelize.literal(GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL);
    if (projectListWhere[Op.and]) {
      projectListWhere[Op.and].push(nigraniProjectExists);
    } else if (Object.keys(projectListWhere).length > 0) {
      projectListWhere = { [Op.and]: [projectListWhere, nigraniProjectExists] };
    } else {
      projectListWhere = { [Op.and]: [nigraniProjectExists] };
    }
  }

  const financialDetailsWhere =
    financialDetailsConditions.length === 0
      ? undefined
      : financialDetailsConditions.length === 1
        ? financialDetailsConditions[0]
        : { [Op.and]: financialDetailsConditions };

  const requiresFinancialDetailsJoin =
    financialDetailsConditions.length > 0 ||
    resolvedCentralUcPending !== null ||
    resolvedStateUcPending !== null;

  const unitsListByRoleSortKeys = ["updatedAt", "titleOrProjectName", "unitCost", "unitCode"];
  const resolvedSortKey = sortKey || "titleOrProjectName";
  const resolvedSortOrder = (sortOrder || "ASC").toUpperCase();
  if (!unitsListByRoleSortKeys.includes(resolvedSortKey)) {
    const error = new Error(
      `Invalid sortKey. Allowed values: ${unitsListByRoleSortKeys.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  if (!LIST_BY_ROLE_SORT_ORDERS.includes(resolvedSortOrder)) {
    const error = new Error(
      `Invalid sortOrder. Allowed values: ${LIST_BY_ROLE_SORT_ORDERS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const listOrder = [[resolvedSortKey, resolvedSortOrder]];

  const unitAttributes = ["Id", "unitCode", "titleOrProjectName", "unitCost", "isGeotagged"];
  if (!unitAttributes.includes(resolvedSortKey)) {
    unitAttributes.push(resolvedSortKey);
  }

  const projectInclude = {
    model: db.projects,
    as: "project",
    required: true,
    attributes: ["isPmjvk", "cgoId"],
    where: projectListWhere,
    include: [
      {
        model: db.cgos,
        as: "cgo",
        attributes: ["Id", "name"],
        required: false,
      },
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
        required: resolvedExcludeUtUnits === true,
        where:
          resolvedExcludeUtUnits === true
            ? { name: { [Op.notIn]: UNION_TERRITORY_STATE_NAMES } }
            : undefined,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: !!stateName,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: !!stateName,
            where: stateName
              ? {
                  name: {
                    [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`,
                  },
                }
              : undefined,
          },
        ],
      },
      {
        model: db.refStatuses,
        as: "refStatus",
        required: true,
        where: { name: "APPROVED" },
        attributes: [],
      },
      {
        model: db.pqProjectTypes,
        as: "pqProjectType",
        attributes: ["name"],
        required: shouldHideNonInfraProjects,
        where: shouldHideNonInfraProjects
          ? {
              name: {
                [Op.ne]:
                  "Non Civil works- Bicycle/ furniture/ Equipment/ Training",
              },
            }
          : undefined,
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: requiresFinancialDetailsJoin,
        where: financialDetailsWhere,
      },
    ],
  };

  const unitWhere = {
    [Op.and]: [
      { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      { [Op.or]: [{ droppedUnit: null }, { droppedUnit: 0 }] },
    ],
  };
  if (shouldOnlyIncludeGeoTagEligibleProjects) {
    unitWhere[Op.and].push({ isNigrani: 1 });
  }
  if (resolvedExcludeToBeDroppedUnits === true) {
    unitWhere[Op.and].push({
      [Op.or]: [
        { noOfUnitsTobedropped: null },
        { noOfUnitsTobedropped: { [Op.lte]: 0 } },
      ],
    });
  }
  if (resolvedMinUnitCost != null) {
    unitWhere[Op.and].push({ unitCost: { [Op.gte]: resolvedMinUnitCost } });
  }
  if (resolvedMaxUnitCost != null) {
    unitWhere[Op.and].push({ unitCost: { [Op.lte]: resolvedMaxUnitCost } });
  }
  if (resolvedIsEligibleForGeotagging === true) {
    unitWhere[Op.and].push({ isEligibleForGeotagging: 1 });
  } else if (resolvedIsEligibleForGeotagging === false) {
    unitWhere[Op.and].push({ isEligibleForGeotagging: 0 });
  }
  if (resolvedIsNigrani === true) {
    unitWhere[Op.and].push({ isNigrani: 1 });
  } else if (resolvedIsNigrani === false) {
    unitWhere[Op.and].push({ isNigrani: 0 });
  }
  if (resolvedIsGeotagged === true) {
    unitWhere[Op.and].push({ isGeotagged: 1 });
  } else if (resolvedIsGeotagged === false) {
    unitWhere[Op.and].push({ isGeotagged: 0 });
  }
  if (searchPattern) {
    unitWhere[Op.and].push({
      [Op.or]: [
        { unitCode: { [Op.iLike]: searchPattern } },
        { titleOrProjectName: { [Op.iLike]: searchPattern } },
        db.sequelize.where(db.sequelize.col("project.projectName"), {
          [Op.iLike]: searchPattern,
        }),
        db.sequelize.where(db.sequelize.col("project.projectUniqueId"), {
          [Op.iLike]: searchPattern,
        }),
      ],
    });
  }

  if (isExport) {
    const exportQuery = {
      attributes: unitAttributes,
      where: unitWhere,
      include: [
        {
          model: db.states,
          as: "state",
          attributes: ["name"],
          required: false,
        },
        {
          model: db.blocks,
          as: "block",
          attributes: ["name"],
          required: false,
        },
        {
          model: db.districts,
          as: "district",
          attributes: ["name"],
          required: false,
        },
        projectInclude,
      ],
      order: listOrder,
      distinct: true,
      subQuery: false,
    };
    if (limitNum != null) {
      exportQuery.limit = limitNum;
      exportQuery.offset = offset;
    }
    const exportRows = await db.projectUnitDetails.findAll(exportQuery);
    const exportPayload = await generateUnitsListByRoleExport(
      buildUnitsListByRoleExportRows(exportRows),
      exportFormat
    );
    return {
      isExport: true,
      buffer: exportPayload.buffer,
      contentType: exportPayload.contentType,
      fileName: exportPayload.fileName,
    };
  }

  if (shouldOnlySelectIds) {
    const idQuery = {
      attributes: ["Id"],
      where: unitWhere,
      include: [projectInclude],
      order: listOrder,
      distinct: true,
      subQuery: false,
      raw: true,
    };
    if (shouldFetchAllMatchingIds) {
      const rows = await db.projectUnitDetails.findAll(idQuery);
      const result = withDmwoCostMeta({
        data: rows.map((row) => row.Id),
        page: 1,
        limit: rows.length,
        total: rows.length,
        totalPages: rows.length > 0 ? 1 : 0,
      });
      if (bypassCache !== "true") {
        await redisService.set(cacheKey, result, 3600);
      }
      return result;
    }
    idQuery.limit = limitNum;
    idQuery.offset = offset;
    const { count, rows } = await db.projectUnitDetails.findAndCountAll(idQuery);
    const result = withDmwoCostMeta({
      data: rows.map((row) => row.Id),
      page: pageNum,
      limit: limitNum,
      total: count,
      totalPages: Math.ceil(count / limitNum),
    });
    if (bypassCache !== "true") {
      await redisService.set(cacheKey, result, 3600);
    }
    return result;
  }

  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    attributes: unitAttributes,
    where: unitWhere,
    include: [
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.dmwoAssetVerifications,
        as: "dmwoAssetVerification",
        attributes: ["status"],
        required: false,
      },
      projectInclude,
    ],
    order: listOrder,
    limit: limitNum,
    offset,
    distinct: true,
    subQuery: false,
  });

  let total = count;
  if (resolvedIsNigrani === true) {
    const yearApprovalIds = await resolveDashboardYearApprovalIds({
      isPmjvk: resolvedIsPmjvk,
      approvalYear,
    });
    const dashboardProjectWhereParts = [
      { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
    ];
    if (Object.keys(roleScopeWhere).length > 0) {
      dashboardProjectWhereParts.push(roleScopeWhere);
    }
    if (stateId) {
      dashboardProjectWhereParts.push({ stateId: { [Op.in]: [stateId] } });
    }
    if (districtId) {
      dashboardProjectWhereParts.push({ districtId: { [Op.in]: [districtId] } });
    }
    if (isCpoScoped) {
      dashboardProjectWhereParts.push(
        db.sequelize.literal(
          buildCpoAssignedProjectFilterSql('"projects"."Id"', cpoProjectIds)
        )
      );
    }
    if (Array.isArray(yearApprovalIds)) {
      dashboardProjectWhereParts.push(
        yearApprovalIds.length === 0
          ? db.sequelize.literal("1 = 0")
          : { yearApproval: { [Op.in]: yearApprovalIds } }
      );
    } else if (approvalYear) {
      dashboardProjectWhereParts.push({ yearApproval: approvalYear });
    }
    const dashboardProjectWhere =
      dashboardProjectWhereParts.length === 1
        ? dashboardProjectWhereParts[0]
        : { [Op.and]: dashboardProjectWhereParts };

    // Remaining units count only projects that still have a marked Nigrani unit
    // in the current list scope. Unmarked projects, including unmarked non-infra,
    // stay out of the header total.
    const matchingProjectIds = await listMatchingProjectIdsForUnits(
      unitWhere,
      projectInclude
    );

    total = await sumDashboardApprovedUnits({
      projectWhere: dashboardProjectWhere,
      projectIds: matchingProjectIds,
      excludeToBeDroppedUnits: resolvedExcludeToBeDroppedUnits === true,
    });
  }

  const result = withDmwoCostMeta({
    data: rows.map((row) => {
      const plain = row.get({ plain: true });
      return {
        Id: plain.Id ?? null,
        unitCode: plain.unitCode ?? null,
        titleOrProjectName: plain.titleOrProjectName ?? null,
        isPmjvk: plain.project?.isPmjvk ?? null,
        pqProjectTypeName: plain.project?.pqProjectType?.name ?? null,
        projectState: plain.project?.state?.name ?? null,
        projectBlock: plain.project?.block?.name ?? null,
        projectDistrict: plain.project?.district?.name ?? null,
        unitState: plain.state?.name ?? null,
        unitBlock: plain.block?.name ?? null,
        unitDistrict: plain.district?.name ?? null,
        unitCost: toNumberOrNull(plain.unitCost),
        isGeotagged: plain.isGeotagged ?? null,
        cgoId: plain.project?.cgoId || plain.project?.cgo?.Id || null,
        cgo: plain.project?.cgo
          ? { Id: plain.project.cgo.Id, name: plain.project.cgo.name }
          : null,
        dmwoAssetVerificationStatus:
          plain.dmwoAssetVerification?.status ?? null,
      };
    }),
    page: pageNum,
    limit: limitNum,
    total,
    totalPages: Math.ceil(count / limitNum),
  });
  await redisService.set(cacheKey, result, 3600);
  return result;
};

const markUnmarkForGeotagging = async (payload = {}, actorId = null) => {
  const {
    mark,
    unitIds,
    selectAll,
    excludedUnitIds,
    search = "",
    onlyIncludeEligibleAmtProjects = "false",
    stateName = null,
    stateId = null,
    districtId = null,
    billDate = null,
    amount = null,
    onlyIncludeGeoTagEligibleProjects = "false",
    sectorId = null,
    projectId = null,
    minCost = null,
    maxCost = null,
    minUnitCost = null,
    maxUnitCost = null,
    centralUcPending = null,
    stateUcPending = null,
    whetherGirlsCentric = null,
    isPmjvk = null,
    isEligibleForGeotagging = null,
    isNigrani = null,
    pqProjectTypeId = null,
    approvalYear = null,
    projectPhysicalStatus = null,
    sortKey = null,
    sortOrder = null,
    reason = null,
    notes = null,
  } = payload;

  const resolvedMark = parseBooleanQueryFilter(mark);
  if (resolvedMark === null) {
    const error = new Error("mark is required and must be true or false.");
    error.statusCode = 400;
    throw error;
  }

  let resolvedReason = null;
  if (reason !== undefined && reason !== null && String(reason).trim() !== "") {
    resolvedReason = String(reason).trim();
    if (resolvedReason.length > 100) {
      const error = new Error("reason must be at most 100 characters.");
      error.statusCode = 400;
      throw error;
    }
  }

  let resolvedNotes = null;
  if (notes !== undefined && notes !== null && String(notes).trim() !== "") {
    resolvedNotes = String(notes).trim();
  }

  let targetUnitIds = [];

  if (isTruthyFlag(selectAll)) {
    const unitsResult = await getUnitsListByRole(
      search,
      null,
      null,
      onlyIncludeEligibleAmtProjects,
      stateName,
      stateId,
      districtId,
      billDate,
      amount,
      "true",
      "true",
      actorId,
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      minUnitCost,
      maxUnitCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      isEligibleForGeotagging,
      isNigrani,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
      sortKey,
      sortOrder,
      "true",
      "true"
    );
    targetUnitIds = unitsResult.data || [];
    const excluded = parseIdList(excludedUnitIds);
    if (excluded.length > 0) {
      const excludedSet = new Set(excluded);
      targetUnitIds = targetUnitIds.filter((id) => !excludedSet.has(id));
    }
  } else {
    targetUnitIds = parseIdList(unitIds);
    if (targetUnitIds.length === 0) {
      const error = new Error("unitIds is required when selectAll is not true.");
      error.statusCode = 400;
      throw error;
    }
  }

  if (targetUnitIds.length === 0) {
    return {
      mark: resolvedMark,
      updatedCount: 0,
      unitIds: [],
    };
  }

  const unitUpdateWhere = {
    [Op.and]: [
      { Id: { [Op.in]: targetUnitIds } },
      { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      { [Op.or]: [{ droppedUnit: null }, { droppedUnit: 0 }] },
    ],
  };

  const matchedUnits = await db.projectUnitDetails.findAll({
    attributes: ["Id", "projectId"],
    where: unitUpdateWhere,
    raw: true,
  });
  const matchedUnitIds = matchedUnits.map((row) => row.Id);
  const matchedProjectIds = [
    ...new Set(matchedUnits.map((row) => row.projectId).filter(Boolean)),
  ];

  if (matchedUnitIds.length === 0) {
    return {
      mark: resolvedMark,
      updatedCount: 0,
      unitIds: [],
    };
  }

  const [updatedRowCount] = await db.projectUnitDetails.update(
    resolvedMark
      ? { isNigrani: 1, nigraniCurrentStatus: "new" }
      : { isNigrani: 0 },
    { where: unitUpdateWhere }
  );

  if (updatedRowCount > 0) {
    await invalidateProjectCache();
  }

  // Count remaining sanctioned units once per project: nUnits − dropped units.
  const updatedCount =
    updatedRowCount > 0
      ? await sumDashboardApprovedUnits({
          projectWhere: {
            [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
          },
          projectIds: matchedProjectIds,
        })
      : 0;

  let assignmentLog = null;
  if (updatedRowCount > 0) {
    assignmentLog = await db.geotaggingEligibilityAssignmentLogs.create({
      actorId: actorId || null,
      action: resolvedMark ? "mark" : "unmark",
      unitCount: updatedCount,
      unitIds: matchedUnitIds,
      reason: resolvedReason,
      notes: resolvedNotes,
      createdBy: actorId || null,
      updatedBy: actorId || null,
    });
  }

  return {
    mark: resolvedMark,
    updatedCount,
    unitIds: matchedUnitIds,
    assignmentLogId: assignmentLog?.Id || null,
  };
};

const getMarkUnmarkActivity = async (page = 1, limit = 10, action = null) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (pageNum - 1) * limitNum;

  const where = {};
  if (action !== undefined && action !== null && String(action).trim() !== "") {
    const resolvedAction = String(action).trim().toLowerCase();
    if (!["mark", "unmark"].includes(resolvedAction)) {
      const error = new Error('Invalid action. Allowed values: mark, unmark');
      error.statusCode = 400;
      throw error;
    }
    where.action = resolvedAction;
  }

  const { count, rows } = await db.geotaggingEligibilityAssignmentLogs.findAndCountAll({
    where,
    include: [
      {
        model: db.users,
        as: "actor",
        attributes: ["Id", "name", "firstName", "lastName"],
        required: false,
      },
    ],
    order: [["createdAt", "DESC"]],
    limit: limitNum,
    offset,
    distinct: true,
  });

  const allUnitIds = [
    ...new Set(rows.flatMap((row) => (Array.isArray(row.unitIds) ? row.unitIds : []))),
  ];

  const unitProjectRows =
    allUnitIds.length > 0
      ? await db.projectUnitDetails.findAll({
          attributes: ["Id", "projectId"],
          where: { Id: { [Op.in]: allUnitIds } },
          raw: true,
        })
      : [];

  const projectIds = [
    ...new Set(unitProjectRows.map((row) => row.projectId).filter(Boolean)),
  ];

  const projects =
    projectIds.length > 0
      ? await db.projects.findAll({
          attributes: ["Id"],
          where: { Id: { [Op.in]: projectIds } },
          include: [
            {
              model: db.pqProjectTypes,
              as: "pqProjectType",
              attributes: ["name"],
              required: false,
            },
            {
              model: db.states,
              as: "state",
              attributes: ["name"],
              required: false,
            },
          ],
        })
      : [];

  const projectMetaById = new Map(
    projects.map((project) => {
      const plain = project.get({ plain: true });
      return [
        plain.Id,
        {
          pqProjectTypeName: plain.pqProjectType?.name || null,
          stateName: plain.state?.name || null,
        },
      ];
    })
  );

  const unitMetaById = new Map(
    unitProjectRows.map((row) => [
      row.Id,
      projectMetaById.get(row.projectId) || {
        pqProjectTypeName: null,
        stateName: null,
      },
    ])
  );

  const resolveActorName = async (actor) => {
    if (!actor) return null;
    const decryptedName = await userService.decryptFieldIfEncrypted(actor.name);
    if (decryptedName && String(decryptedName).trim()) {
      return String(decryptedName).trim();
    }
    const decryptedFirstName = await userService.decryptFieldIfEncrypted(actor.firstName);
    const decryptedLastName = await userService.decryptFieldIfEncrypted(actor.lastName);
    const fullName = [decryptedFirstName, decryptedLastName].filter(Boolean).join(" ").trim();
    return fullName || null;
  };

  const actorNameById = new Map();
  await Promise.all(
    rows.map(async (row) => {
      if (!row.actorId || actorNameById.has(row.actorId)) return;
      actorNameById.set(row.actorId, await resolveActorName(row.actor));
    })
  );

  const data = rows.map((row) => {
    const logUnitIds = Array.isArray(row.unitIds) ? row.unitIds : [];
    const pqProjectTypeNames = [
      ...new Set(
        logUnitIds
          .map((unitId) => unitMetaById.get(unitId)?.pqProjectTypeName)
          .filter((name) => name != null && String(name).trim() !== "")
      ),
    ];
    const stateNames = [
      ...new Set(
        logUnitIds
          .map((unitId) => unitMetaById.get(unitId)?.stateName)
          .filter((name) => name != null && String(name).trim() !== "")
      ),
    ];

    return {
      unitCount: row.unitCount,
      unitIds: logUnitIds,
      action: row.action,
      actorId: row.actorId,
      actorName: row.actorId ? actorNameById.get(row.actorId) || null : null,
      pqProjectTypeNames,
      stateNames,
      reason: row.reason || null,
      notes: row.notes || null,
      createdAt: row.createdAt,
    };
  });

  return {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};

/**
 * Shared filter scope for units-list-by-role and geotagging-eligible-units-summary.
 */
const buildUnitsListByRoleScope = async ({
  search = "",
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  districtId = null,
  billDate = null,
  amount = null,
  roleBasedListing = "false",
  actorId = null,
  onlyIncludeGeoTagEligibleProjects = "false",
  sectorId = null,
  projectId = null,
  minCost = null,
  maxCost = null,
  minUnitCost = null,
  maxUnitCost = null,
  centralUcPending = null,
  stateUcPending = null,
  whetherGirlsCentric = null,
  isPmjvk = null,
  isEligibleForGeotagging = null,
  isNigrani = null,
  pqProjectTypeId = null,
  approvalYear = null,
  projectPhysicalStatus = null,
  projectAttributes = ["isPmjvk"],
} = {}) => {
  const shouldApplyRoleBasedListing = roleBasedListing === "true";
  const shouldOnlyIncludeGeoTagEligibleProjects =
    onlyIncludeGeoTagEligibleProjects === "true";
  const resolvedMinCost = normalizeProjectCostFilter(minCost);
  const resolvedMaxCost = normalizeProjectCostFilter(maxCost);
  const resolvedMinUnitCost = normalizeProjectCostFilter(minUnitCost);
  const resolvedMaxUnitCost = normalizeProjectCostFilter(maxUnitCost);
  const resolvedCentralUcPending = parseBooleanQueryFilter(centralUcPending);
  const resolvedStateUcPending = parseBooleanQueryFilter(stateUcPending);
  const resolvedWhetherGirlsCentric = parseBooleanQueryFilter(whetherGirlsCentric);
  const resolvedIsPmjvk = parseBooleanQueryFilter(isPmjvk);
  const resolvedIsEligibleForGeotagging = parseBooleanQueryFilter(isEligibleForGeotagging);
  const resolvedIsNigrani = parseBooleanQueryFilter(isNigrani);
  const resolvedProjectPhysicalStatus =
    parseProjectPhysicalStatusFilter(projectPhysicalStatus);
  const resolvedPqProjectTypeIds = resolvePqProjectTypeIds(pqProjectTypeId);
  const resolvedSectorIds = [...new Set(parseIdList(sectorId))].sort();
  const shouldOnlyIncludeEligible = onlyIncludeEligibleAmtProjects === "true";
  const searchPattern = search ? `%${search.trim()}%` : null;

  if (resolvedMinCost != null && resolvedMaxCost != null && resolvedMinCost > resolvedMaxCost) {
    const error = new Error("Invalid cost filter. minCost cannot be greater than maxCost.");
    error.statusCode = 400;
    throw error;
  }
  if (
    resolvedMinUnitCost != null &&
    resolvedMaxUnitCost != null &&
    resolvedMinUnitCost > resolvedMaxUnitCost
  ) {
    const error = new Error(
      "Invalid unit cost filter. minUnitCost cannot be greater than maxUnitCost."
    );
    error.statusCode = 400;
    throw error;
  }

  const projectListConditions = [];
  const financialDetailsConditions = [];

  if (billDate) {
    const dateParsed = new Date(billDate);
    if (!isNaN(dateParsed.getTime())) {
      const year = dateParsed.getFullYear();
      if (year >= 2026) {
        const pmjvkScheme = await db.projectSchemes.findOne({
          where: {
            [db.Sequelize.Op.or]: [{ name: "PMJVK" }, { label: "PMJVK" }],
          },
        });
        if (pmjvkScheme) {
          projectListConditions.push({ projectSchemeId: pmjvkScheme.Id });
        }
      }
    }
  }

  if (amount && !isNaN(parseFloat(amount))) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal(
          // central_share_bill (not total_billed_amount, and converted from
          // rupees to lakhs) — total_billed_amount is the combined
          // central+state gross total; comparing that against centralSupport
          // (central-only, lakhs) both double-counts the state's share and
          // compares mismatched units.
          `${sqlNumeric('"centralSupport"')} - (${sqlNumeric(`COALESCE("totalCentralUcReceived", 0)`)} + ${sqlRupeesToLakhs(`COALESCE("central_share_bill", 0)`)})`
        ),
        { [Op.gte]: D(amount).toString() }
      )
    );
  } else if (shouldOnlyIncludeEligible) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal(
          // central_share_bill (not total_billed_amount, and converted from
          // rupees to lakhs) — total_billed_amount is the combined
          // central+state gross total; comparing that against centralSupport
          // (central-only, lakhs) both double-counts the state's share and
          // compares mismatched units.
          `${sqlNumeric('"centralSupport"')} - (${sqlNumeric(`COALESCE("totalCentralUcReceived", 0)`)} + ${sqlRupeesToLakhs(`COALESCE("central_share_bill", 0)`)})`
        ),
        { [Op.gt]: 0 }
      )
    );
  }

  if (stateId) {
    projectListConditions.push({ stateId: { [db.Sequelize.Op.in]: [stateId] } });
  }
  if (districtId) {
    projectListConditions.push({ districtId: { [db.Sequelize.Op.in]: [districtId] } });
  }
  if (resolvedSectorIds.length > 0) {
    projectListConditions.push({ sectorId: { [Op.in]: resolvedSectorIds } });
  }
  if (projectId) {
    const trimmedProjectId = String(projectId).trim();
    if (trimmedProjectId) {
      projectListConditions.push({
        [Op.or]: [{ Id: trimmedProjectId }, { projectUniqueId: trimmedProjectId }],
      });
    }
  }
  if (resolvedIsPmjvk === true) {
    projectListConditions.push({ isPmjvk: 1 });
  } else if (resolvedIsPmjvk === false) {
    projectListConditions.push({ isPmjvk: 0 });
  }
  if (resolvedPqProjectTypeIds.length > 0) {
    projectListConditions.push({ pqProjectTypeId: { [Op.in]: resolvedPqProjectTypeIds } });
  }
  if (approvalYear) {
    projectListConditions.push({ yearApproval: approvalYear });
  }
  if (resolvedProjectPhysicalStatus) {
    projectListConditions.push(buildPhysicalStatusLiteral(resolvedProjectPhysicalStatus));
  }
  if (resolvedWhetherGirlsCentric === true) {
    projectListConditions.push({ whetherGirlsCentric: "Yes" });
  } else if (resolvedWhetherGirlsCentric === false) {
    projectListConditions.push({
      [Op.or]: [
        { whetherGirlsCentric: null },
        { whetherGirlsCentric: { [Op.ne]: "Yes" } },
      ],
    });
  }

  if (resolvedMinCost != null) {
    financialDetailsConditions.push({ totalProjectCost: { [Op.gte]: resolvedMinCost } });
  }
  if (resolvedMaxCost != null) {
    financialDetailsConditions.push({ totalProjectCost: { [Op.lte]: resolvedMaxCost } });
  }
  if (resolvedCentralUcPending === true) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal('"centralSupport" - COALESCE("totalCentralUcReceived", 0)'),
        { [Op.gt]: 0 }
      )
    );
  } else if (resolvedCentralUcPending === false) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal('"centralSupport" - COALESCE("totalCentralUcReceived", 0)'),
        { [Op.lte]: 0 }
      )
    );
  }
  if (resolvedStateUcPending === true) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal('"stateSupport" - COALESCE("totalStateUcReceived", 0)'),
        { [Op.gt]: 0 }
      )
    );
  } else if (resolvedStateUcPending === false) {
    financialDetailsConditions.push(
      db.sequelize.where(
        db.sequelize.literal('"stateSupport" - COALESCE("totalStateUcReceived", 0)'),
        { [Op.lte]: 0 }
      )
    );
  }

  if (shouldApplyRoleBasedListing) {
    const roleScopeWhere = {};
    await applyRoleBasedListingScope(roleScopeWhere, actorId);
    if (Object.keys(roleScopeWhere).length > 0) {
      projectListConditions.push(roleScopeWhere);
    }
  }

  projectListConditions.push({
    [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
  });

  const unitsListScopeWhere = {};
  if (stateId) unitsListScopeWhere.stateId = stateId;
  if (districtId) unitsListScopeWhere.districtId = districtId;
  if (shouldApplyRoleBasedListing) {
    await applyRoleBasedListingScope(unitsListScopeWhere, actorId);
  }

  let projectListWhere =
    projectListConditions.length === 0
      ? {}
      : projectListConditions.length === 1
        ? projectListConditions[0]
        : { [Op.and]: projectListConditions };

  if (shouldOnlyIncludeGeoTagEligibleProjects) {
    const nigraniProjectExists = db.sequelize.literal(GEO_TAG_ELIGIBLE_UNIT_EXISTS_SQL);
    if (projectListWhere[Op.and]) {
      projectListWhere[Op.and].push(nigraniProjectExists);
    } else if (Object.keys(projectListWhere).length > 0) {
      projectListWhere = { [Op.and]: [projectListWhere, nigraniProjectExists] };
    } else {
      projectListWhere = { [Op.and]: [nigraniProjectExists] };
    }
  }

  const financialDetailsWhere =
    financialDetailsConditions.length === 0
      ? undefined
      : financialDetailsConditions.length === 1
        ? financialDetailsConditions[0]
        : { [Op.and]: financialDetailsConditions };

  const projectInclude = {
    model: db.projects,
    as: "project",
    required: true,
    attributes: projectAttributes,
    where: projectListWhere,
    include: [
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: !!stateName,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: !!stateName,
            where: stateName
              ? {
                  name: {
                    [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`,
                  },
                }
              : undefined,
          },
        ],
      },
      {
        model: db.refStatuses,
        as: "refStatus",
        required: true,
        where: { name: "APPROVED" },
        attributes: [],
      },
      {
        model: db.pqProjectTypes,
        as: "pqProjectType",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: financialDetailsConditions.length > 0,
        where: financialDetailsWhere,
      },
    ],
  };

  const unitWhere = {
    [Op.and]: [
      { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      { [Op.or]: [{ droppedUnit: null }, { droppedUnit: 0 }] },
    ],
  };
  if (shouldOnlyIncludeGeoTagEligibleProjects) {
    unitWhere[Op.and].push({ isNigrani: 1 });
  }
  if (resolvedMinUnitCost != null) {
    unitWhere[Op.and].push({ unitCost: { [Op.gte]: resolvedMinUnitCost } });
  }
  if (resolvedMaxUnitCost != null) {
    unitWhere[Op.and].push({ unitCost: { [Op.lte]: resolvedMaxUnitCost } });
  }
  if (resolvedIsEligibleForGeotagging === true) {
    unitWhere[Op.and].push({ isEligibleForGeotagging: 1 });
  } else if (resolvedIsEligibleForGeotagging === false) {
    unitWhere[Op.and].push({ isEligibleForGeotagging: 0 });
  }
  if (resolvedIsNigrani === true) {
    unitWhere[Op.and].push({ isNigrani: 1 });
  } else if (resolvedIsNigrani === false) {
    unitWhere[Op.and].push({ isNigrani: 0 });
  }
  if (searchPattern) {
    unitWhere[Op.and].push({
      [Op.or]: [
        { unitCode: { [Op.iLike]: searchPattern } },
        { titleOrProjectName: { [Op.iLike]: searchPattern } },
        db.sequelize.where(db.sequelize.col("project.projectName"), {
          [Op.iLike]: searchPattern,
        }),
        db.sequelize.where(db.sequelize.col("project.projectUniqueId"), {
          [Op.iLike]: searchPattern,
        }),
      ],
    });
  }

  const hasGeographicScope = hasStateOrDistrictListingScope(
    unitsListScopeWhere,
    stateId,
    districtId
  );
  const hasOtherFilters = Boolean(
    (search && String(search).trim()) ||
      billDate ||
      (amount && !isNaN(parseFloat(amount))) ||
      shouldOnlyIncludeEligible ||
      resolvedSectorIds.length > 0 ||
      projectId ||
      (stateName && String(stateName).trim()) ||
      resolvedMinCost != null ||
      resolvedMaxCost != null ||
      resolvedMinUnitCost != null ||
      resolvedMaxUnitCost != null ||
      resolvedCentralUcPending != null ||
      resolvedStateUcPending != null ||
      resolvedWhetherGirlsCentric != null ||
      resolvedIsPmjvk != null ||
      resolvedIsEligibleForGeotagging != null ||
      resolvedIsNigrani != null ||
      resolvedPqProjectTypeIds.length > 0 ||
      approvalYear ||
      resolvedProjectPhysicalStatus ||
      shouldOnlyIncludeGeoTagEligibleProjects
  );

  return {
    projectInclude,
    unitWhere,
    isIndiaWideUnfiltered: !hasGeographicScope && !hasOtherFilters,
  };
};


/**
 * Same filter universe as units-list-by-role (state/district/role/search/etc.).
 * Nigrani metrics always force isNigrani=1 on top of that scope.
 * India-wide (no filters / no role geo-scope): totalUnits / totalInfraUnits
 * come from getPmjvkDashboard (totalUnits / infraUnits).
 * Scoped: totalUnits = matching unit-row count; totalInfraUnits is that count
 * excluding pqProjectType "Non Civil works- Bicycle/ furniture/ Equipment/ Training".
 */
const getGeotaggingEligibleUnitsSummary = async (filters = {}, actorId = null) => {
  const { getPmjvkDashboard } = require("./dashboardService");

  const scopeArgs = {
    search: filters.search || "",
    onlyIncludeEligibleAmtProjects:
      filters.onlyIncludeEligibleAmtProjects || "false",
    stateName: filters.stateName || null,
    stateId: filters.stateId || null,
    districtId: filters.districtId || null,
    billDate: filters.billDate || null,
    amount: filters.amount || null,
    roleBasedListing: "true",
    actorId,
    onlyIncludeGeoTagEligibleProjects:
      filters.onlyIncludeGeoTagEligibleProjects || "false",
    sectorId: filters.sectorId || null,
    projectId: filters.projectId || null,
    minCost: filters.minCost || null,
    maxCost: filters.maxCost || null,
    minUnitCost: filters.minUnitCost || null,
    maxUnitCost: filters.maxUnitCost || null,
    centralUcPending: filters.centralUcPending || null,
    stateUcPending: filters.stateUcPending || null,
    whetherGirlsCentric: filters.whetherGirlsCentric || null,
    isPmjvk: filters.isPmjvk || null,
    isEligibleForGeotagging: filters.isEligibleForGeotagging || null,
    isNigrani: filters.isNigrani || null,
    pqProjectTypeId: filters.pqProjectTypeId || null,
    approvalYear: filters.approvalYear || null,
    projectPhysicalStatus: filters.projectPhysicalStatus || null,
  };

  // Metric universe: same list scope, but do not inherit isNigrani/isEligible flags
  // (eligible/geotagged definitions always force isNigrani=1 below).
  const metricScope = await buildUnitsListByRoleScope({
    ...scopeArgs,
    isNigrani: null,
    isEligibleForGeotagging: null,
    projectAttributes: [],
  });
  const totalScope = await buildUnitsListByRoleScope({
    ...scopeArgs,
    projectAttributes: [],
  });

  const withExtraUnitFilters = (unitWhere, extra = []) => ({
    [Op.and]: [...(unitWhere[Op.and] || []), ...extra],
  });

  const eligibleWhere = withExtraUnitFilters(metricScope.unitWhere, [
    { isNigrani: 1 },
  ]);
  const geotaggedWhere = withExtraUnitFilters(metricScope.unitWhere, [
    { isNigrani: 1 },
    { isGeotagged: 1 },
  ]);
  const nonGeotaggedWhere = withExtraUnitFilters(metricScope.unitWhere, [
    { isNigrani: 1 },
    { [Op.or]: [{ isGeotagged: 0 }, { isGeotagged: null }] },
  ]);

  const countScopedUnits = (unitWhere, projectInclude) =>
    db.projectUnitDetails.count({
      where: unitWhere,
      include: [projectInclude],
      distinct: true,
      col: "Id",
    });

  const NON_CIVIL_PQ_PROJECT_TYPE_NAME =
    "Non Civil works- Bicycle/ furniture/ Equipment/ Training";

  const computeDashboardStyleTotals = async () => {
    const dashboard = await getPmjvkDashboard({});
    return {
      totalUnits: dashboard.totalUnits,
      totalInfraUnits: dashboard.infraUnits,
    };
  };

  const countEligibleStates = async () => {
    // Slim include: keep only joins required by filters (avoid GROUP BY collisions).
    const slimIncludes = (metricScope.projectInclude.include || [])
      .filter(
        (inc) =>
          inc.as === "refStatus" ||
          (inc.as === "financialDetails" && inc.required) ||
          (inc.as === "district" && inc.required)
      )
      .map((inc) => ({ ...inc, attributes: [] }));

    const rows = await db.projectUnitDetails.findAll({
      attributes: [
        [
          db.Sequelize.fn("DISTINCT", db.Sequelize.col("project.stateId")),
          "stateId",
        ],
      ],
      where: eligibleWhere,
      include: [
        {
          model: db.projects,
          as: "project",
          required: true,
          attributes: [],
          where: metricScope.projectInclude.where,
          include: slimIncludes,
        },
      ],
      raw: true,
      subQuery: false,
    });
    return rows.filter((row) => row.stateId != null).length;
  };

  const infraProjectInclude = {
    ...totalScope.projectInclude,
    include: (totalScope.projectInclude.include || []).map((inc) =>
      inc.as === "pqProjectType"
        ? {
            ...inc,
            required: true,
            where: {
              ...(inc.where || {}),
              name: { [Op.ne]: NON_CIVIL_PQ_PROJECT_TYPE_NAME },
            },
          }
        : inc
    ),
  };

  const dashboardStyleTotalsPromise = metricScope.isIndiaWideUnfiltered
    ? computeDashboardStyleTotals()
    : Promise.resolve(null);

  const [
    totalGeotaggingEligibleUnits,
    geotaggedUnits,
    nonGeotaggedUnits,
    totalGeotaggingEligibleUnitsStates,
    scopedTotalUnits,
    scopedInfraUnits,
    dashboardStyleTotals,
  ] = await Promise.all([
    countScopedUnits(eligibleWhere, metricScope.projectInclude),
    countScopedUnits(geotaggedWhere, metricScope.projectInclude),
    countScopedUnits(nonGeotaggedWhere, metricScope.projectInclude),
    countEligibleStates(),
    metricScope.isIndiaWideUnfiltered
      ? Promise.resolve(null)
      : countScopedUnits(totalScope.unitWhere, totalScope.projectInclude),
    metricScope.isIndiaWideUnfiltered
      ? Promise.resolve(null)
      : countScopedUnits(totalScope.unitWhere, infraProjectInclude),
    dashboardStyleTotalsPromise,
  ]);

  const totalUnits = dashboardStyleTotals?.totalUnits ?? scopedTotalUnits;
  const totalInfraUnits =
    dashboardStyleTotals?.totalInfraUnits ?? scopedInfraUnits;

  return {
    totalGeotaggingEligibleUnits,
    geotaggedUnits,
    nonGeotaggedUnits,
    totalGeotaggingEligibleUnitsStates,
    totalUnits,
    totalInfraUnits,
    totalUnitsNotEligibleForGeotagging:
      totalUnits - totalGeotaggingEligibleUnits,
  };
};

const getProjectListV2 = async (
  actorId,
  search = "",
  page = 1,
  limit = 100,
  stateId = null,
  districtId = null,
  createdByRole = null,
  sortKey = "createdAt",
  sortOrder = "DESC",
  displayStatus = null
) => {
  const { currentUser, allowedCreatorRoleIds, additionalScopeChecks } = await resolveListV2ActorContext(actorId);

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 100);
  const offset = (pageNum - 1) * limitNum;
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } },
    ];
  }
  if (stateId) {
    where.stateId = stateId;
  }
  if (districtId) {
    where.districtId = districtId;
  }
  if (districtId) {
    where.districtId = districtId;
  }

  // await applyListV2VisibilityFilters({
  //   where,
  //   currentUser,
  //   allowedCreatorRoleIds,
  //   additionalScopeChecks,
  //   createdByRole,
  // });

  if (displayStatus) {
    andConditions.push(
      db.sequelize.literal(
        `(${projectDisplayStatusSql()}) = ${db.sequelize.escape(displayStatus)}`
      )
    );
  }

  where[db.Sequelize.Op.and] = andConditions;

  const resolvedSortKey = sortKey || "createdAt";
  const resolvedSortOrder = (sortOrder || "DESC").toUpperCase();

  if (!LIST_V2_SORT_KEYS.includes(resolvedSortKey)) {
    const error = new Error(
      `Invalid sortKey. Allowed values: ${LIST_V2_SORT_KEYS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  if (!LIST_V2_SORT_ORDERS.includes(resolvedSortOrder)) {
    const error = new Error(
      `Invalid sortOrder. Allowed values: ${LIST_V2_SORT_ORDERS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const { count, rows } = await projects.findAndCountAll({
    attributes: [
      "Id",
      "projectUniqueId",
      "projectName",
      [db.sequelize.literal(`(${projectDisplayStatusSql()})`), "displayStatus"],
      "currentLevelStatus",
      "approvalPipeline",
      "currentLevelIndex",
      "lastRemark",
      "createdByRole",
      "createdByDistrict",
      "createdByState",
      "createdAt"
    ],
    where,
    include: [
      {
        model: db.projectApprovalLogs,
        as: "approvalLogs",
        attributes: [
          "Id",
          "action",
          "levelIndex",
          "previousStatus",
          "newStatus",
          "remarks",
          "actorId",
          "actorRoleId",
          "batchId",
          "createdAt",
        ],
        include: [
          {
            model: db.roles,
            as: "actorRole",
            attributes: ["name"],
          },
        ],
        order: [["createdAt", "DESC"]],
        separate: true,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"]
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: ["centralSupport", "totalCentralUcReceived", "total_billed_amount"],
      },
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
      }
    ],
    order: [[resolvedSortKey, resolvedSortOrder]],
    limit: limitNum,
    offset,
    distinct: true,
  });

  const data = rows.map((project) => ({
    Id: project.Id,
    projectName: project?.projectName || null,
    stateName: project?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project?.approvalFinancialYear?.value || null,
    projectUniqueId: project.projectUniqueId || null,
    displayStatus: project?.displayStatus || null,
    createdAt: project?.createdAt || null,
    createdByRole: project?.createdByRole || null,
    createdByDistrict: project?.createdByDistrict || null,
    createdByState: project?.createdByState || null,
    approvalPipeline: project?.approvalPipeline || null,
    currentLevelIndex: project?.currentLevelIndex || null,
    currentLevelStatus: project?.currentLevelStatus || null,
    lastRemark: project?.lastRemark || null,
    approvalLogs: project?.approvalLogs || null,
  }));

  return {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};


const getProjectDisplayStatusValues = async () => {
  const whereClauses = [
    `(${projectDisplayStatusSql("p")}) IS NOT NULL`,
  ];
  const rows = await db.sequelize.query(
    `SELECT DISTINCT (${projectDisplayStatusSql("p")}) AS "displayStatus"
     FROM "projects" p
     WHERE ${whereClauses.join(" AND ")}
     ORDER BY "displayStatus" ASC`,
    {
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  return rows.map((row) => row.displayStatus).filter(Boolean);
};

const getIncompleteProjectsByStateId = async (stateId) => {
  const cacheKey = `pms:project:incomplete:${stateId || "all"}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;
  const where = {
    status: {
      [db.Sequelize.Op.notIn]: ['Complete', 'Completed']
    }
  };

  if (stateId) {
    where.stateId = stateId;
  }

  const rows = await projects.findAll({
    attributes: [
      "Id",
      "projectUniqueId",
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "projectName",
      ],
      [
        db.sequelize.literal(
          `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
        ),
        "blockName",
      ],
    ],
    where,
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
        ],
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
      },
    ],
    order: [
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "ASC",
      ],
    ],
  });

  // Transform to match the requested output format
  const result = rows.map((project) => ({
    Id: project.Id,
    projectName: project.getDataValue("projectName"),
    stateName: project.district?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project.approvalFinancialYear?.value || null,
    blockName: project.getDataValue("blockName"),
    projectUniqueId: project.projectUniqueId,
  }));
  await redisService.set(cacheKey, result, 3600);
  return result;
};

const getMilestoneList = async ({
  page = 1,
  limit = 10,
  search = "",
  projectId,
  status,
  stateId,
  districtId,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (pageNum - 1) * limitNum;

  const where = {};
  const projectWhere = {};

  // Direct filters on projectMilestones
  if (projectId) {
    where.projectId = projectId;
  }
  if (status) {
    where.status = { [db.Sequelize.Op.iLike]: `%${status.trim()}%` };
  }

  // Filters via project table
  if (stateId) {
    projectWhere.stateId = stateId;
  }
  if (districtId) {
    projectWhere.districtId = districtId;
  }

  // Search logic
  if (search && search.trim() !== "") {
    const searchPattern = `%${search.trim()}%`;
    where[db.Sequelize.Op.or] = [
      { milestoneName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { milestoneDescription: { [db.Sequelize.Op.iLike]: searchPattern } },
      { "$project.projectName$": { [db.Sequelize.Op.iLike]: searchPattern } },
      { "$project.projectUniqueId$": { [db.Sequelize.Op.iLike]: searchPattern } },
    ];
  }

  const { count, rows } = await db.projectMilestones.findAndCountAll({
    where,
    include: [
      {
        model: db.projects,
        where: Object.keys(projectWhere).length > 0 ? projectWhere : undefined,
        attributes: ["Id", "projectName", "projectUniqueId", "stateId", "districtId"],
        include: [
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
          },
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
        ],
      },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: { entityType: "PROJECT_MILESTONE" },
      },
    ],
    order: [
      ["createdAt", "DESC"],
      ["milestoneTargetDate", "ASC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
    subQuery: false,
  });

  return {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const pickDefined = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

const isMissingRequiredValue = (value) => {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
};

const PROJECT_FIELD_LABELS = {
  projectName: "Project name",
  districtId: "District",
  stateId: "State",
  sectorId: "Sector",
  projectTypeId: "Project type",
  infrastructureType: "Infrastructure type",
  nUnits: "Number of units",
  beneficiaryDetail: "Beneficiary details",
  likelyNumberOfBeneficaries: "Likely number of beneficiaries",
  likelyNumberOfEmployeementGenerated: "Likely employment generated",
  projectUniqueId: "Project unique ID",
  projectStartDate: "Project start date",
  projectEndDate: "Project end date",
  titleOrProjectName: "Unit title",
  areaTypeId: "Area type",
  blockId: "Block",
  address: "Address",
  unitCost: "Unit cost",
  totalProjectCost: "Total project cost",
  baseFinancialYearId: "Base financial year",
  centralSupport: "Central support",
  stateSupport: "State support",
  isLandAvailable: "Land availability",
  isLandInPossession: "Land in possession",
  landOwnedBy: "Land owned by",
  landArea: "Land area",
  landAreaUnitId: "Land area unit",
  landRemAcqPercent: "Remaining land acquisition (%)",
  likelyDatePendingLandAcq: "Expected date for pending land acquisition",
  isFreeFromEncumrance: "Free from encumbrance",
  isDisputedLand: "Disputed land status",
  milestoneName: "Milestone name",
  milestoneDescription: "Milestone description",
  milestoneStartDate: "Milestone start date",
  milestoneTargetDate: "Milestone target date",
  cost: "Milestone cost",
  contactPersonName: "Contact person name",
  contactPhone: "Contact phone",
  contactPersonEmail: "Contact email",
  contactPersonDesignation: "Contact person designation",
};

const getFieldLabel = (field) => PROJECT_FIELD_LABELS[field] || field;

const collectMissingFieldMessages = (
  source,
  fields,
  { booleanFields = [] } = {}
) => {
  if (!source) return [];

  const messages = [];
  for (const field of fields) {
    const value = source[field];
    if (booleanFields.includes(field)) {
      if (value === null || value === undefined) {
        messages.push(`${getFieldLabel(field)} is required`);
      }
      continue;
    }
    if (isMissingRequiredValue(value)) {
      messages.push(`${getFieldLabel(field)} is required`);
    }
  }
  return messages;
};

const pushValidationSection = (sections, section, errors) => {
  if (errors.length > 0) {
    sections.push({ section, errors });
  }
};

const buildProjectValidationFailure = (projectId, project, sections) => ({
  projectId,
  projectName: project?.projectName?.trim() || null,
  projectUniqueId: project?.projectUniqueId || null,
  sections,
});

const PROJECT_FILLED_SCALAR_FIELDS = [
  "projectName",
  "districtId",
  "stateId",
  "sectorId",
  "projectTypeId",
  "infrastructureType",
  "nUnits",
  "beneficiaryDetail",
  "likelyNumberOfBeneficaries",
  "likelyNumberOfEmployeementGenerated",
  "projectUniqueId",
];

const PROJECT_FILLED_UNIT_FIELDS = [
  "titleOrProjectName",
  "areaTypeId",
  "blockId",
  "address",
  "unitCost",
];

const PROJECT_FILLED_FINANCIAL_FIELDS = [
  "totalProjectCost",
  "baseFinancialYearId",
  "centralSupport",
  "stateSupport",
];

const PROJECT_FILLED_LAND_FIELDS = [
  "isLandAvailable",
  "isLandInPossession",
  "landOwnedBy",
  "landArea",
  "landAreaUnitId",
  "landRemAcqPercent",
  "likelyDatePendingLandAcq",
  "isFreeFromEncumrance",
  "isDisputedLand",
];

const PROJECT_FILLED_DATE_FIELDS = ["projectStartDate", "projectEndDate"];

const PROJECT_FILLED_MILESTONE_FIELDS = [
  "milestoneName",
  "milestoneDescription",
  "milestoneStartDate",
  "milestoneTargetDate",
  "cost",
];

const PROJECT_FILLED_CONTACT_FIELDS = [
  "contactPersonName",
  "contactPhone",
  "contactPersonEmail",
  "contactPersonDesignation",
];

const checkProjectsFilled = async (projectIds) => {
  if (!Array.isArray(projectIds) || projectIds.length === 0) {
    return [
      buildProjectValidationFailure(null, null, [
        {
          section: "Request",
          errors: ["At least one project must be provided"],
        },
      ]),
    ];
  }

  const uniqueProjectIds = [...new Set(projectIds.filter(Boolean))];
  const rows = await projects.findAll({
    where: { Id: { [Op.in]: uniqueProjectIds } },
    include: [
      { model: db.projectUnitDetails, as: "unitDetails", required: false },
      { model: db.projectFinancialDetails, as: "financialDetails", required: false },
      { model: db.projectLandDetails, as: "landDetails", required: false },
      { model: db.projectMilestones, as: "projectMilestones", required: false },
      { model: db.projectContactDetails, as: "contactDetails", required: false },
    ],
  });

  const projectById = new Map(rows.map((row) => [row.Id, row]));
  const failures = [];

  for (const projectId of uniqueProjectIds) {
    const sections = [];
    const project = projectById.get(projectId);

    if (!project) {
      failures.push(
        buildProjectValidationFailure(projectId, null, [
          {
            section: "Project",
            errors: ["This project could not be found"],
          },
        ])
      );
      continue;
    }

    pushValidationSection(
      sections,
      "Project overview",
      collectMissingFieldMessages(project, PROJECT_FILLED_SCALAR_FIELDS)
    );

    const units = project.unitDetails || [];
    if (!units.length) {
      pushValidationSection(sections, "Units", [
        "At least one unit must be added in Project overview",
      ]);
    } else {
      units.forEach((unit, index) => {
        const unitLabel =
          unit.titleOrProjectName?.trim() || `Unit ${index + 1}`;
        pushValidationSection(
          sections,
          unitLabel,
          collectMissingFieldMessages(unit, PROJECT_FILLED_UNIT_FIELDS)
        );
      });
    }

    if (!project.financialDetails) {
      pushValidationSection(sections, "Financial details", [
        "Financial details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Financial details",
        collectMissingFieldMessages(
          project.financialDetails,
          PROJECT_FILLED_FINANCIAL_FIELDS
        )
      );
    }

    if (!project.landDetails) {
      pushValidationSection(sections, "Land details", [
        "Land details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Land details",
        collectMissingFieldMessages(project.landDetails, PROJECT_FILLED_LAND_FIELDS, {
          booleanFields: [
            "isLandAvailable",
            "isLandInPossession",
            "isFreeFromEncumrance",
            "isDisputedLand",
          ],
        })
      );
    }

    pushValidationSection(
      sections,
      "Project schedule",
      collectMissingFieldMessages(project, PROJECT_FILLED_DATE_FIELDS)
    );

    const milestones = project.projectMilestones || [];
    if (!milestones.length) {
      pushValidationSection(sections, "Milestones", [
        "At least one milestone must be added",
      ]);
    } else {
      milestones.forEach((milestone, index) => {
        const milestoneLabel =
          milestone.milestoneName?.trim() || `Milestone ${index + 1}`;
        pushValidationSection(
          sections,
          milestoneLabel,
          collectMissingFieldMessages(milestone, PROJECT_FILLED_MILESTONE_FIELDS)
        );
      });
    }

    if (!project.contactDetails) {
      pushValidationSection(sections, "Contact details", [
        "Contact details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Contact details",
        collectMissingFieldMessages(
          project.contactDetails,
          PROJECT_FILLED_CONTACT_FIELDS
        )
      );
    }

    if (sections.length > 0) {
      failures.push(buildProjectValidationFailure(projectId, project, sections));
    }
  }

  return failures.length === 0 ? true : failures;
};

const assertProjectsFilled = async (projectIds) => {
  const result = await checkProjectsFilled(projectIds);
  if (result !== true) {
    const error = new Error(
      result.length === 1
        ? `Please complete all required details for "${result[0].projectName || result[0].projectUniqueId || result[0].projectId}" before proceeding.`
        : `Please complete all required details for ${result.length} projects before proceeding.`
    );
    error.statusCode = 400;
    error.validationErrors = result;
    throw error;
  }
};

const upsertOneToOneByProject = async (Model, projectId, fields, actorId, transaction) => {
  const data = pickDefined({ ...fields, updatedBy: actorId });
  const fieldKeys = Object.keys(data).filter((k) => k !== "updatedBy");
  if (fieldKeys.length === 0) return null;

  const existing = await Model.findOne({ where: { projectId }, transaction });
  if (existing) {
    await Model.update(data, { where: { Id: existing.Id }, transaction });
    return existing.Id;
  }

  const created = await Model.create(
    { ...data, projectId, createdBy: actorId, updatedBy: actorId },
    { transaction }
  );
  return created.Id;
};

// Derives the userProjects status / isFunctional for each unit from its projectUnitDetails progress
// columns, so a new assignment starts with the unit's real progress instead of "Assigned".
// Returns Map<unitId, { status, isFunctional }>.
const getUnitAssignmentStatusMap = async (unitIds, transaction) => {
  const uniqueUnitIds = [...new Set((unitIds || []).filter(Boolean))];
  if (!uniqueUnitIds.length) return new Map();

  const units = await db.projectUnitDetails.findAll({
    where: { Id: { [Op.in]: uniqueUnitIds } },
    attributes: [
      "Id",
      "noOfUnitsCompleted",
      "noOfUnitsFunctional",
      "noOfUnitsCompletedNotFunctional",
      "noOfUnitsWorkInProgress",
      "noOfUnitsNotStarted",
    ],
    raw: true,
    transaction,
  });

  return new Map(
    units.map((unit) => {
      const is = (column) => Number(unit[column]) === 1;

      let status = "Assigned";
      if (
        is("noOfUnitsCompleted") ||
        is("noOfUnitsFunctional") ||
        is("noOfUnitsCompletedNotFunctional")
      ) {
        status = "Completed";
      } else if (is("noOfUnitsWorkInProgress")) {
        status = "In Progress";
      } else if (is("noOfUnitsNotStarted")) {
        status = "Not Started";
      }

      // userProjects.isFunctional is NOT NULL (DB default false), so fall back to false
      // explicitly — bulkCreate would otherwise send NULL for rows missing the key.
      const isFunctional = is("noOfUnitsFunctional");

      return [unit.Id, { status, isFunctional }];
    })
  );
};

const unitAssignmentStatusFields = (statusMap, unitId) =>
  statusMap.get(unitId) || { status: "Assigned", isFunctional: false };

const propagateProjectAssignmentsToUnit = async (projectId, unitId, transaction) => {
  // Find all assignments for this project in userProjects...
  const assignments = await db.userProjects.findAll({
    where: { projectId },
    include: [
      {
        model: db.users,
        attributes: ["Id"],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    transaction,
  });

  const payloads = [];
  const statusMap = await getUnitAssignmentStatusMap([unitId], transaction);

  for (const assignment of assignments) {
    const roleName = assignment.user?.role?.name;
    const isTargetOfficer = roleName === FIELD_OFFICER_ROLE_NAME || roleName === DISTRICT_OFFICER_ROLE_NAME;

    if (isTargetOfficer) {
      payloads.push({
        projectId: unitId, // Storing unit ID in projectId
        userId: assignment.userId,
        ...unitAssignmentStatusFields(statusMap, unitId),
        remarks: assignment.remarks ?? null,
      });
    }
  }

  if (payloads.length > 0) {
    // Check if assignments already exist for the unit to avoid duplicates
    const existingUnitAssignments = await db.userProjects.findAll({
      where: {
        projectId: unitId,
        userId: { [Op.in]: payloads.map((p) => p.userId) },
      },
      transaction,
    });

    const existingUserIds = new Set(existingUnitAssignments.map((a) => a.userId));
    const payloadsToCreate = payloads.filter((p) => !existingUserIds.has(p.userId));

    if (payloadsToCreate.length > 0) {
      await db.userProjects.bulkCreate(payloadsToCreate, { transaction });
    }
  }
};

const upsertOneToManyItems = async (Model, projectId, items, actorId, transaction) => {
  if (!Array.isArray(items)) return;

  const existingRows = await Model.findAll({ where: { projectId }, transaction });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await Model.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, ...rest } = item;
    const data = pickDefined(rest);
    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error(`Invalid ${Model.name} id for this project`);
      }
      await Model.update(
        { ...data, updatedBy: actorId },
        { where: { Id }, transaction }
      );
    } else {
      const createdUnit = await Model.create(
        { ...data, projectId, createdBy: actorId, updatedBy: actorId },
        { transaction }
      );
      if (
        Model.name === "projectUnitDetails" &&
        Number(createdUnit.droppedUnit || 0) <= 0 &&
        Number(createdUnit.noOfUnitsTobedropped || 0) <= 0
      ) {
        await propagateProjectAssignmentsToUnit(projectId, createdUnit.Id, transaction);
      }
    }
  }
};

const upsertProjectAttachments = async (projectId, items, actorId, transaction) => {
  if (!Array.isArray(items)) return;

  const entityType = "PROJECT";
  const existingRows = await db.attachments.findAll({
    where: { entityId: projectId, entityType },
    transaction,
  });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await db.attachments.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, entityId: _entityId, entityType: _entityType, ...rest } = item;
    const data = pickDefined({ ...rest, updatedBy: actorId });

    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error("Invalid attachment id for this project");
      }
      await db.attachments.update(data, { where: { Id }, transaction });
    } else {
      await db.attachments.create(
        {
          ...data,
          entityId: projectId,
          entityType,
          createdBy: actorId,
          updatedBy: actorId,
        },
        { transaction }
      );
    }
  }
};

const upsertEntityAttachments = async (
  entityId,
  entityType,
  items,
  actorId,
  transaction
) => {
  if (!Array.isArray(items)) return;

  const existingRows = await db.attachments.findAll({
    where: { entityId, entityType },
    transaction,
  });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await db.attachments.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, entityId: _entityId, entityType: _entityType, ...rest } = item;
    const data = pickDefined({ ...rest, updatedBy: actorId });

    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error(`Invalid attachment id for ${entityType}`);
      }
      await db.attachments.update(data, { where: { Id }, transaction });
    } else {
      await db.attachments.create(
        {
          ...data,
          entityId,
          entityType,
          createdBy: actorId,
          updatedBy: actorId,
        },
        { transaction }
      );
    }
  }
};

const bulkCreateEntityDocuments = async (
  entityId,
  entityType,
  documentItems,
  actorId,
  transaction
) => {
  const items = Array.isArray(documentItems) ? documentItems : [];
  if (items.length === 0) return;

  const documentRows = items.map((document) => ({
    Id: genrateUUI(),
    documentType: document.documentType ?? null,
    signerName: document.signerName ?? null,
    signerDesignation: document.signerDesignation ?? null,
    entityType,
    entityId,
  }));

  await db.documents.bulkCreate(documentRows, { transaction });

  const attachmentRows = [];
  items.forEach((document, index) => {
    const documentId = documentRows[index]?.Id;
    if (!documentId || !Array.isArray(document.attachments)) return;

    for (const attachment of document.attachments) {
      attachmentRows.push({
        Id: genrateUUI(),
        entityId: documentId,
        entityType: "DOCUMENT",
        attachmentType: attachment.attachmentType ?? null,
        name: attachment.name ?? null,
        path: attachment.path,
        createdBy: actorId,
        updatedBy: actorId,
      });
    }
  });

  if (attachmentRows.length > 0) {
    await db.attachments.bulkCreate(attachmentRows, { transaction });
  }
};

const replaceEntityDocuments = async (
  entityId,
  entityType,
  documentItems,
  actorId,
  transaction
) => {
  const existingDocs = await db.documents.findAll({
    where: { entityId, entityType },
    attributes: ["Id"],
    transaction,
  });
  const existingDocIds = existingDocs.map((doc) => doc.Id);

  if (existingDocIds.length > 0) {
    await db.attachments.destroy({
      where: {
        entityId: { [Op.in]: existingDocIds },
        entityType: "DOCUMENT",
      },
      transaction,
    });
    await db.documents.destroy({
      where: { Id: { [Op.in]: existingDocIds } },
      transaction,
    });
  }

  await bulkCreateEntityDocuments(
    entityId,
    entityType,
    documentItems,
    actorId,
    transaction
  );
};

const maybeRegenerateProjectUniqueId = async (
  project,
  { districtId, sectorId, baseFinancialYearId },
  transaction
) => {
  const nextDistrictId =
    districtId !== undefined ? districtId : project.districtId;
  const nextSectorId = sectorId !== undefined ? sectorId : project.sectorId;

  let nextBaseFyId = baseFinancialYearId;
  if (nextBaseFyId === undefined) {
    const financial = await db.projectFinancialDetails.findOne({
      where: { projectId: project.Id },
      transaction,
    });
    nextBaseFyId = financial?.baseFinancialYearId;
  }

  if (!nextDistrictId || !nextSectorId || !nextBaseFyId) return null;

  const districtChanged =
    districtId !== undefined && districtId !== project.districtId;
  const sectorChanged = sectorId !== undefined && sectorId !== project.sectorId;

  let baseFyChanged = false;
  if (baseFinancialYearId !== undefined) {
    const financial = await db.projectFinancialDetails.findOne({
      where: { projectId: project.Id },
      transaction,
    });
    baseFyChanged = baseFinancialYearId !== financial?.baseFinancialYearId;
  }

  if (!districtChanged && !sectorChanged && !baseFyChanged) return null;

  return generateProjectUniqueId(
    nextDistrictId,
    nextSectorId,
    nextBaseFyId,
    transaction
  );
};

const saveProjectOverviewSection = async (project, payload, actorId, transaction) => {
  const {
    unitDetails,
    beneficiaryDetail,
    otherInfoJson,
    ...projectFields
  } = payload;

  const actor = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    transaction,
  });

  validateProjectOverviewGeoAccess(actor, project, {
    districtId: projectFields.districtId,
    stateId: projectFields.stateId,
  });

  const projectUpdate = pickDefined({
    projectName: projectFields.projectName,
    stateId: projectFields.stateId,
    districtId: projectFields.districtId,
    sectorId: projectFields.sectorId,
    projectTypeId: projectFields.projectTypeId,
    projectSubTypeId: projectFields.projectSubTypeId,
    infrastructureType: projectFields.infrastructureType,
    beneficiaryDetail: beneficiaryDetail,
    likelyNumberOfBeneficaries: projectFields.likelyNumberOfBeneficaries,
    likelyNumberOfEmployeementGenerated: projectFields.likelyNumberOfEmployeementGenerated,
    otherInfoJson,
    updatedBy: actorId,
  });

  const projectUniqueId = await maybeRegenerateProjectUniqueId(
    project,
    {
      districtId: projectFields.districtId,
      sectorId: projectFields.sectorId,
    },
    transaction
  );
  if (projectUniqueId) {
    projectUpdate.projectUniqueId = projectUniqueId;
  }

  if (Object.keys(projectUpdate).length > 1) {
    await projects.update(projectUpdate, {
      where: { Id: project.Id },
      transaction,
    });
  }

  await upsertOneToManyItems(
    db.projectUnitDetails,
    project.Id,
    unitDetails,
    actorId,
    transaction
  );
};

const saveFinancialAndPlanningSection = async (
  project,
  payload,
  actorId,
  transaction
) => {
  const {
    totalProjectCost,
    baseFinancialYearId,
    centralSupport,
    stateSupport,
    stateBudgetHead,
    isLandAvailable,
    isLandInPossession,
    landOwnedBy,
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
    isFreeFromEncumrance,
    isDisputedLand,
    projectStartDate,
    projectEndDate,
    milestoneDetails,
    attachments,
  } = payload;

  const financialFields = pickDefined({
    totalProjectCost,
    baseFinancialYearId,
    centralSupport,
    stateSupport,
    stateBudgetHead,
  });
  await upsertOneToOneByProject(
    db.projectFinancialDetails,
    project.Id,
    financialFields,
    actorId,
    transaction
  );

  const landFields = pickDefined({
    isLandAvailable,
    isLandInPossession,
    landOwnedBy,
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
    isFreeFromEncumrance,
    isDisputedLand,
  });
  await upsertOneToOneByProject(
    db.projectLandDetails,
    project.Id,
    landFields,
    actorId,
    transaction
  );

  const projectUpdate = pickDefined({
    projectStartDate,
    projectEndDate,
    updatedBy: actorId,
  });

  const projectUniqueId = await maybeRegenerateProjectUniqueId(
    project,
    {
      baseFinancialYearId,
    },
    transaction
  );
  if (projectUniqueId) {
    projectUpdate.projectUniqueId = projectUniqueId;
  }

  if (Object.keys(projectUpdate).length > 1) {
    await projects.update(projectUpdate, {
      where: { Id: project.Id },
      transaction,
    });
  }

  await upsertOneToManyItems(
    db.projectMilestones,
    project.Id,
    milestoneDetails,
    actorId,
    transaction
  );
  await upsertProjectAttachments(project.Id, attachments, actorId, transaction);
};

const saveDocumentsAndContactSection = async (
  project,
  payload,
  actorId,
  transaction
) => {
  const {
    documents,
    contactPersonName,
    contactPersonEmail,
    contactPhone,
    contactPersonDesignation,
  } = payload;

  if (documents !== undefined) {
    await replaceEntityDocuments(
      project.Id,
      "PROJECT",
      documents,
      actorId,
      transaction
    );
  }

  const contactFields = pickDefined({
    contactPersonName,
    contactPersonEmail,
    contactPhone,
    contactPersonDesignation,
  });

  await upsertOneToOneByProject(
    db.projectContactDetails,
    project.Id,
    contactFields,
    actorId,
    transaction
  );
};

const saveProjectSection = async (projectId, section, payload, actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const project = await projects.findByPk(projectId, { transaction });
    if (!project) {
      throw new Error("Project not found");
    }

    switch (section) {
      case "PROJECT_OVERVIEW":
        await saveProjectOverviewSection(project, payload, actorId, transaction);
        break;
      case "FINANCIAL_AND_PLANNING":
        await saveFinancialAndPlanningSection(
          project,
          payload,
          actorId,
          transaction
        );
        break;
      case "DOCUMENTS_AND_CONTACT":
        await saveDocumentsAndContactSection(
          project,
          payload,
          actorId,
          transaction
        );
        break;
      default:
        throw new Error(`Unsupported section: ${section}`);
    }

    await transaction.commit();
    await invalidateProjectCache(projectId);
    return { Id: projectId, section };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const createProjectDocument = async (payload, actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const {
      projectId,
      attachments,
      entityId: _entityId,
      entityType: _entityType,
      ...documentPayload
    } = payload || {};

    if (!projectId) {
      throw new Error("projectId is required");
    }

    const project = await projects.findByPk(projectId, { transaction });
    if (!project) {
      throw new Error("Project not found");
    }

    const documentData = pickDefined({
      ...documentPayload,
      entityId: projectId,
      entityType: "PROJECT",
    });

    const createdDocument = await db.documents.create(documentData, { transaction });

    await upsertEntityAttachments(
      createdDocument.Id,
      "DOCUMENT",
      attachments,
      actorId,
      transaction
    );

    await transaction.commit();
    await invalidateProjectCache(projectId);
    return createdDocument;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const resolveCreatorRoleKey = (role) => {
  if (!role?.name) return null;
  if (ALLOWED_INIT_CREATOR_ROLES.includes(role.name)) {
    return role.name;
  }
  return null;
};

const initProject = async (actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "roleId", "districtId", "stateId"],
      include: [{ model: db.roles, as: "role", attributes: ["Id", "name"] }],
      transaction,
    });

    const creatorRoleKey = resolveCreatorRoleKey(user?.role);
    if (!creatorRoleKey) {
      const error = new Error(
        "Only District, State, CGO, or Implementing Agency roles can initialize a project"
      );
      error.statusCode = 403;
      throw error;
    }

    const approvalPipeline = APPROVAL_PIPELINE_TEMPLATES[creatorRoleKey];

    const project = await projects.create(
      {
        createdBy: actorId,
        updatedBy: actorId,
        createdByRole: user?.roleId || null,
        createdByDistrict: user?.districtId || null,
        createdByState: user?.stateId || null,
        approvalPipeline,
        currentLevelIndex: 0,
        currentLevelStatus: PROJECT_LEVEL_STATUS.DRAFT,
      },
      { transaction }
    );

    await db.projectFinancialDetails.create(
      {
        projectId: project.Id,
        createdBy: actorId,
        updatedBy: actorId,
      },
      { transaction }
    );

    await transaction.commit();
    await invalidateProjectCache(project.Id);
    return { Id: project.Id };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const submitProject = async (projectId, actorId, remarks) => {
  await assertProjectsFilled([projectId]);

  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "roleId"],
      include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
      transaction,
    });

    if (!ALLOWED_SUBMIT_ROLES.includes(user?.role?.name)) {
      const error = new Error(
        "Only District, Implementing Agency, Line Ministry, or Ministry roles can submit a project"
      );
      error.statusCode = 403;
      throw error;
    }

    const project = await projects.findByPk(projectId, {
      attributes: [
        "Id",
        "approvalPipeline",
        "currentLevelIndex",
        "currentLevelStatus",
      ],
      transaction,
    });
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      throw error;
    }

    const pipeline = project.approvalPipeline;
    const levelIndex = project.currentLevelIndex ?? 0;
    const previousStatus = project.currentLevelStatus;
    const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
      ? pipeline[levelIndex]
      : [];

    if (!currentLevelRoles.includes(user.role.name)) {
      const error = new Error(
        "Project is not at your approval level"
      );
      error.statusCode = 403;
      throw error;
    }

    const nextLevelIndex = levelIndex + 1;
    if (!Array.isArray(pipeline) || nextLevelIndex >= pipeline.length) {
      const error = new Error(
        "Project cannot be submitted beyond the final approval level"
      );
      error.statusCode = 400;
      throw error;
    }

    await projects.update(
      {
        currentLevelIndex: nextLevelIndex,
        currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
        updatedBy: actorId,
        ...buildLastRemarkUpdate(remarks),
      },
      { where: { Id: projectId }, transaction }
    );

    await recordProjectApprovalChange({
      projectId,
      action: "SUBMIT",
      levelIndex,
      previousStatus,
      newStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
      remarks,
      actorId,
      actorRoleId: user.roleId ?? user.role?.Id ?? null,
      transaction,
    });

    await transaction.commit();
    await invalidateProjectCache(projectId);

    return {
      Id: projectId,
      currentLevelIndex: nextLevelIndex,
      currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const approveOrRejectProject = async (
  projectId,
  payload,
  actorId,
  transaction = null
) => {
  const { action, remarks } = payload || {};

  if (!APPROVE_REJECT_ACTIONS.includes(action)) {
    const error = new Error(
      `action must be "${PROJECT_LEVEL_STATUS.APPROVED}" or "${PROJECT_LEVEL_STATUS.REJECTED}"`
    );
    error.statusCode = 400;
    throw error;
  }

  if (!transaction) {
    await assertProjectsFilled([projectId]);
  }

  const user = await db.users.findByPk(actorId, {
    attributes: ["Id", "roleId"],
    include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
    transaction,
  });

  if (!ALLOWED_APPROVE_REJECT_ROLES.includes(user?.role?.name)) {
    const error = new Error(
      "Only Line Ministry or Ministry roles can approve or reject a project"
    );
    error.statusCode = 403;
    throw error;
  }

  const project = await projects.findByPk(projectId, {
    attributes: [
      "Id",
      "approvalPipeline",
      "currentLevelIndex",
      "currentLevelStatus",
    ],
    transaction,
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  const pipeline = project.approvalPipeline;
  const levelIndex = project.currentLevelIndex ?? 0;
  const previousStatus = project.currentLevelStatus;
  const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
    ? pipeline[levelIndex]
    : [];

  if (!currentLevelRoles.includes(user.role.name)) {
    const error = new Error("Project is not at your approval level");
    error.statusCode = 403;
    throw error;
  }

  await projects.update(
    {
      currentLevelStatus: action,
      updatedBy: actorId,
      ...buildLastRemarkUpdate(remarks),
    },
    { where: { Id: projectId }, transaction }
  );

  await recordProjectApprovalChange({
    projectId,
    action,
    levelIndex,
    previousStatus,
    newStatus: action,
    remarks,
    actorId,
    actorRoleId: user.roleId ?? user.role?.Id ?? null,
    transaction,
  });

  if (!transaction) {
    await invalidateProjectCache(projectId);
  }

  return {
    Id: projectId,
    currentLevelIndex: levelIndex,
    currentLevelStatus: action,
  };
};

const sendForFinancialPlanning = async (projectId, actorId, remarks) => {
  await assertProjectsFilled([projectId]);

  const transaction = await db.sequelize.transaction();

  try {
    const approveResult = await approveOrRejectProject(
      projectId,
      { action: PROJECT_LEVEL_STATUS.APPROVED, remarks },
      actorId,
      transaction
    );

    await projects.update(
      {
        financialPlanningEnabled: true,
        updatedBy: actorId,
      },
      { where: { Id: projectId }, transaction }
    );

    await transaction.commit();
    await invalidateProjectCache(projectId);

    return {
      ...approveResult,
      financialPlanningEnabled: true,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const saveFinancialPlanning = async (payload, actorId) => {
  const { projectId, financialPlanning } = payload || {};

  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  if (financialPlanning === undefined) {
    const error = new Error("financialPlanning is required");
    error.statusCode = 400;
    throw error;
  }

  const user = await db.users.findByPk(actorId, {
    attributes: ["Id"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });

  if (!ALLOWED_SAVE_FINANCIAL_PLANNING_ROLES.includes(user?.role?.name)) {
    const error = new Error(
      "Only State or CGO roles can save financial planning"
    );
    error.statusCode = 403;
    throw error;
  }

  const project = await projects.findByPk(projectId, {
    attributes: ["Id", "financialPlanningEnabled"],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  if (!project.financialPlanningEnabled) {
    const error = new Error(
      "Financial planning is not enabled for this project"
    );
    error.statusCode = 400;
    throw error;
  }

  const financialDetails = await db.projectFinancialDetails.findOne({
    where: { projectId },
    attributes: ["Id"],
  });
  if (!financialDetails) {
    const error = new Error("Project financial details not found");
    error.statusCode = 404;
    throw error;
  }

  await db.projectFinancialDetails.update(
    {
      financialPlanning,
      updatedBy: actorId,
    },
    { where: { Id: financialDetails.Id } }
  );

  await invalidateProjectCache(projectId);

  return {
    projectId,
    financialPlanning,
  };
};

const submitProjectBatch = async (payload, actorId) => {
  const { projects: projectItems = [], documents: documentItems = [], remarks } =
    payload || {};

  if (!Array.isArray(projectItems) || projectItems.length === 0) {
    const error = new Error("At least one project is required");
    error.statusCode = 400;
    throw error;
  }

  const projectIds = projectItems.map((item) => item?.Id).filter(Boolean);
  if (projectIds.length !== projectItems.length) {
    const error = new Error("Each project must include an Id");
    error.statusCode = 400;
    throw error;
  }

  if (new Set(projectIds).size !== projectIds.length) {
    const error = new Error("Duplicate project Ids are not allowed");
    error.statusCode = 400;
    throw error;
  }

  await assertProjectsFilled(projectIds);

  const transaction = await db.sequelize.transaction();

  try {
    const priorityByProjectId = new Map(
      projectItems.map((item) => [item.Id, item.priorityString ?? null])
    );

    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "stateId", "roleId"],
      include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
      transaction,
    });

    const roleName = user?.role?.name;
    if (!ALLOWED_BATCH_SUBMIT_ROLES.includes(roleName)) {
      const error = new Error(
        "Only CGO or State roles can submit projects as a batch"
      );
      error.statusCode = 403;
      throw error;
    }

    if (!user?.stateId) {
      const error = new Error("Actor stateId is required to create a batch");
      error.statusCode = 400;
      throw error;
    }

    const dbProjects = await projects.findAll({
      where: { Id: { [Op.in]: projectIds } },
      attributes: [
        "Id",
        "approvalPipeline",
        "currentLevelIndex",
        "currentLevelStatus",
      ],
      transaction,
    });

    if (dbProjects.length !== projectIds.length) {
      const error = new Error("One or more projects were not found");
      error.statusCode = 404;
      throw error;
    }

    for (const project of dbProjects) {
      const pipeline = project.approvalPipeline;
      const levelIndex = project.currentLevelIndex ?? 0;
      const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
        ? pipeline[levelIndex]
        : [];

      if (!currentLevelRoles.includes(roleName)) {
        const error = new Error(
          "One or more projects are not at your approval level"
        );
        error.statusCode = 403;
        throw error;
      }

      const nextLevelIndex = levelIndex + 1;
      if (!Array.isArray(pipeline) || nextLevelIndex >= pipeline.length) {
        const error = new Error(
          "One or more projects cannot be submitted beyond the final approval level"
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const state = await db.states.findByPk(user.stateId, {
      attributes: ["Id", "shortName"],
      transaction,
    });

    if (!state) {
      const error = new Error("Actor state not found");
      error.statusCode = 404;
      throw error;
    }

    if (!state.shortName) {
      const error = new Error("State short name is required to create a batch");
      error.statusCode = 400;
      throw error;
    }

    const financialYearStart = getCurrentFinancialYearStart();
    const existingBatchCount = await db.projectBatches.count({
      where: {
        stateId: user.stateId,
        financialYearStart,
      },
      transaction,
    });
    const sequenceNumber = formatBatchSequenceNumber(existingBatchCount);
    const slug = buildBatchSlug(
      state.shortName,
      financialYearStart,
      sequenceNumber
    );

    const batch = await db.projectBatches.create(
      {
        stateId: user.stateId,
        financialYearStart,
        slug,
      },
      { transaction }
    );

    const projectUpdateRows = dbProjects.map((project) => {
      const levelIndex = project.currentLevelIndex ?? 0;
      return {
        Id: project.Id,
        batchId: batch.Id,
        priorityString: priorityByProjectId.get(project.Id),
        currentLevelIndex: levelIndex + 1,
        currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
        updatedBy: actorId,
      };
    });

    await Promise.all(
      projectUpdateRows.map((row) =>
        projects.update(
          {
            batchId: row.batchId,
            priorityString: row.priorityString,
            currentLevelIndex: row.currentLevelIndex,
            currentLevelStatus: row.currentLevelStatus,
            updatedBy: row.updatedBy,
            ...buildLastRemarkUpdate(remarks),
          },
          { where: { Id: row.Id }, transaction }
        )
      )
    );

    const actorRoleId = user.roleId ?? user.role?.Id ?? null;
    await db.projectApprovalLogs.bulkCreate(
      dbProjects.map((project) => {
        const levelIndex = project.currentLevelIndex ?? 0;
        return {
          Id: genrateUUI(),
          projectId: project.Id,
          action: "BATCH_SUBMIT",
          levelIndex,
          previousStatus: project.currentLevelStatus,
          newStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
          remarks: remarks ?? null,
          actorId,
          actorRoleId,
          batchId: batch.Id,
          createdBy: actorId,
          updatedBy: actorId,
        };
      }),
      { transaction }
    );

    await bulkCreateEntityDocuments(
      batch.Id,
      "PROJECT_BATCH",
      documentItems,
      actorId,
      transaction
    );

    await transaction.commit();
    await Promise.all(projectIds.map((id) => invalidateProjectCache(id)));

    return {
      Id: batch.Id,
      slug: batch.slug,
      stateId: batch.stateId,
      financialYearStart: batch.financialYearStart,
      projectIds,
      documentCount: Array.isArray(documentItems) ? documentItems.length : 0,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const softDeleteFieldOfficerAssignmentsForUnits = async (unitIds, transaction) => {
  if (!unitIds.length) {
    return 0;
  }

  const existingAssignments = await db.userProjects.findAll({
    where: {
      projectId: { [Op.in]: unitIds },
      isActive: true,
    },
    attributes: ["Id"],
    include: [
      {
        model: db.users,
        attributes: ["Id"],
        required: true,
        include: [
          {
            model: db.roles,
            as: "role",
            attributes: ["name"],
            required: true,
          },
        ],
      },
    ],
    transaction,
  });

  const assignmentIdsToDeactivate = existingAssignments
    .filter((row) => isFieldOfficerAssignableRole(row.user?.role?.name))
    .map((row) => row.Id);

  if (assignmentIdsToDeactivate.length > 0) {
    await db.userProjects.update(
      { isActive: false },
      {
        where: { Id: { [Op.in]: assignmentIdsToDeactivate } },
        transaction,
      }
    );
  }

  return assignmentIdsToDeactivate.length;
};

const syncFieldOfficerUnitAssignments = async ({
  projectIds,
  userId,
  remarks,
  transaction,
}) => {
  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  const user = await db.users.findByPk(userId, {
    attributes: ["Id"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    transaction,
  });

  if (!user) {
    const error = new Error("User not found");
    error.statusCode = 404;
    throw error;
  }

  if (user.role?.name !== FIELD_OFFICER_ROLE_NAME) {
    const error = new Error("User must have the Field Officer role");
    error.statusCode = 400;
    throw error;
  }

  const foundProjects = await projects.findAll({
    where: { Id: { [Op.in]: projectIds } },
    attributes: ["Id"],
    transaction,
  });

  if (foundProjects.length !== projectIds.length) {
    const foundIds = new Set(foundProjects.map((project) => project.Id));
    const missingIds = projectIds.filter((id) => !foundIds.has(id));
    const error = new Error(
      `Project not found for Id(s): ${missingIds.join(", ")}`
    );
    error.statusCode = 404;
    throw error;
  }

  const projectUnits = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
    },
    attributes: ["Id"],
    transaction,
  });

  const unitIds = projectUnits.map((unit) => unit.Id);
  const deactivatedCount = await softDeleteFieldOfficerAssignmentsForUnits(
    unitIds,
    transaction
  );

  const eligibleUnits = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      isNigrani: 1,
      // refStatusId: 1,
      [Op.and]: [
        { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ noOfUnitsTobedropped: null }, { noOfUnitsTobedropped: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      ],
    },
    attributes: ["Id", "projectId"],
    transaction,
  });

  let created = [];

  if (eligibleUnits.length > 0) {
    const statusMap = await getUnitAssignmentStatusMap(
      eligibleUnits.map((unit) => unit.Id),
      transaction
    );
    created = await db.userProjects.bulkCreate(
      eligibleUnits.map((unit) => ({
        userId,
        projectId: unit.Id,
        ...unitAssignmentStatusFields(statusMap, unit.Id),
        isActive: true,
        remarks: remarks ?? null,
      })),
      { transaction, returning: true }
    );
  }

  return {
    userId,
    projectIds,
    deactivatedCount,
    createdCount: created.length,
    assignments: created,
  };
};

const ASSIGNABLE_OFFICER_ROLE_NAMES = [
  FIELD_OFFICER_ROLE_NAME,
  DISTRICT_OFFICER_ROLE_NAME,
  STATE_OFFICER_ROLE_NAME,
  CGO_FIELD_OFFICER_ROLE_NAME,
  CGO_DISTRICT_OFFICER_ROLE_NAME,
  CGO_STATE_OFFICER_ROLE_NAME,
];

const isCgoAssignableOfficerRole = (roleName) =>
  ROLE_BASED_LISTING_CGO_ROLES.includes(roleName);

const isFieldOfficerAssignableRole = (roleName) =>
  roleName === FIELD_OFFICER_ROLE_NAME ||
  roleName === CGO_FIELD_OFFICER_ROLE_NAME;

/** Projects that have at least one active Nigrani unit (isNigrani = 1). */
const NIGRANI_UNIT_EXISTS_FOR_ASSIGNMENT_SQL = `
  EXISTS (
    SELECT 1
    FROM "projectUnitDetails" pud
    WHERE pud."projectId" = "projects"."Id"
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
  )
`;

/**
 * Eligible projects for auto-assignment by geo.
 * requireCgo=true  → project.cgoId must equal target officer's cgoId
 * requireCgo=false → cgoId IS NULL (regular officers)
 */
const getEligibleProjectIdsByScope = async (
  { stateId, districtId, requireCgo = false, cgoId = null },
  transaction
) => {
  const andConditions = [
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
    db.sequelize.literal(NIGRANI_UNIT_EXISTS_FOR_ASSIGNMENT_SQL),
  ];

  if (requireCgo) {
    if (!cgoId) {
      return [];
    }
    andConditions.push({ cgoId });
  } else {
    andConditions.push({ cgoId: null });
  }

  const where = {
    //refStatusId: 1,
    [Op.and]: andConditions,
  };

  if (stateId) {
    where.stateId = stateId;
  } else if (districtId) {
    where.districtId = districtId;
  } else {
    return [];
  }

  const foundProjects = await projects.findAll({
    where,
    attributes: ["Id"],
    transaction,
  });

  return foundProjects.map((project) => project.Id);
};

const getProjectUnitsForProjects = async (projectIds, transaction) => {
  if (!projectIds.length) {
    return { allUnitIds: [], eligibleUnitIds: [] };
  }

  const allUnits = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      isNigrani: 1,
    },
    attributes: ["Id"],
    transaction,
  });

  const eligibleUnits = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      isNigrani: 1,
      // refStatusId: 1,
      [Op.and]: [
        { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ noOfUnitsTobedropped: null }, { noOfUnitsTobedropped: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      ],
    },
    attributes: ["Id"],
    transaction,
  });

  return {
    allUnitIds: allUnits.map((unit) => unit.Id),
    eligibleUnitIds: eligibleUnits.map((unit) => unit.Id),
  };
};

/**
 * Units that assignOfficer can create assignments for on a project
 * (same filters as getProjectUnitsForProjects eligibleUnitIds).
 */
const parseOfficerAssignedFilter = (value, paramName) => {
  if (value === undefined || value === null || value === "") return null;
  if (
    value === true ||
    value === 1 ||
    value === "1" ||
    String(value).toLowerCase() === "true"
  ) {
    return true;
  }
  if (
    value === false ||
    value === 0 ||
    value === "0" ||
    String(value).toLowerCase() === "false"
  ) {
    return false;
  }
  const error = new Error(
    `${paramName} must be true/false or 1/0 when provided`
  );
  error.statusCode = 400;
  throw error;
};

const UNIT_FIELD_OFFICER_ASSIGNED_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "userProjects" up
    INNER JOIN "users" u ON u."Id" = up."userId"
    INNER JOIN "roles" r ON r."Id" = u."roleId"
    WHERE up."projectId" = "projectUnitDetails"."Id"
      AND r."name" = '${FIELD_OFFICER_ROLE_NAME}'
      AND up."isActive" = true
  )
`;

const UNIT_CGO_FIELD_OFFICER_ASSIGNED_EXISTS_SQL = `
  EXISTS (
    SELECT 1
    FROM "userProjects" up
    INNER JOIN "users" u ON u."Id" = up."userId"
    INNER JOIN "roles" r ON r."Id" = u."roleId"
    WHERE up."projectId" = "projectUnitDetails"."Id"
      AND r."name" = '${CGO_FIELD_OFFICER_ROLE_NAME}'
      AND up."isActive" = true
  )
`;

const getAssignableUnitsForProject = async (
  projectId,
  {
    fieldOfficerAssigned = null,
    cgoFieldOfficerAssigned = null,
    page = 1,
    size = 20,
    limit,
  } = {}
) => {
  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  const foAssignedFilter = parseOfficerAssignedFilter(
    fieldOfficerAssigned,
    "fieldOfficerAssigned"
  );
  const cgoFoAssignedFilter = parseOfficerAssignedFilter(
    cgoFieldOfficerAssigned,
    "cgoFieldOfficerAssigned"
  );
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.max(1, parseInt(size ?? limit, 10) || 20);
  const offset = (pageNum - 1) * sizeNum;

  const project = await projects.findByPk(projectId, {
    attributes: ["Id"],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  const whereAnd = [
    { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
    { [Op.or]: [{ noOfUnitsTobedropped: null }, { noOfUnitsTobedropped: { [Op.lte]: 0 } }] },
    { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
  ];

  if (foAssignedFilter === true) {
    whereAnd.push(db.Sequelize.literal(UNIT_FIELD_OFFICER_ASSIGNED_EXISTS_SQL));
  } else if (foAssignedFilter === false) {
    whereAnd.push(
      db.Sequelize.literal(`NOT ${UNIT_FIELD_OFFICER_ASSIGNED_EXISTS_SQL.trim()}`)
    );
  }

  if (cgoFoAssignedFilter === true) {
    whereAnd.push(
      db.Sequelize.literal(UNIT_CGO_FIELD_OFFICER_ASSIGNED_EXISTS_SQL)
    );
  } else if (cgoFoAssignedFilter === false) {
    whereAnd.push(
      db.Sequelize.literal(
        `NOT ${UNIT_CGO_FIELD_OFFICER_ASSIGNED_EXISTS_SQL.trim()}`
      )
    );
  }

  const unitWhere = {
    projectId,
    isNigrani: 1,
    [Op.and]: whereAnd,
  };
  const unitOrder = [
    ["titleOrProjectName", "ASC"],
    ["unitCode", "ASC"],
  ];

  // Paginate unit IDs first so the FO 1:N join cannot inflate page size/count.
  const { count, rows: pageRows } = await db.projectUnitDetails.findAndCountAll({
    where: unitWhere,
    attributes: ["Id"],
    order: unitOrder,
    limit: sizeNum,
    offset,
    distinct: true,
    col: "Id",
  });

  const pageUnitIds = pageRows.map((row) => row.Id);
  let units = [];
  if (pageUnitIds.length > 0) {
    const fetched = await db.projectUnitDetails.findAll({
      where: { Id: { [Op.in]: pageUnitIds } },
      attributes: ["Id", "titleOrProjectName", "unitCode"],
      include: [
        {
          model: db.userProjects,
          as: "userProjects",
          required: false,
          where: { isActive: true },
          attributes: ["Id", "userId", "status", "createdAt"],
          include: [
            {
              model: db.users,
              attributes: [
                "Id",
                "firstName",
                "lastName",
                "name",
                "email",
                "phoneNumber",
                "username",
              ],
              required: true,
              include: [
                {
                  model: db.roles,
                  as: "role",
                  attributes: ["name"],
                  required: true,
                  where: {
                    name: {
                      [Op.in]: [
                        FIELD_OFFICER_ROLE_NAME,
                        CGO_FIELD_OFFICER_ROLE_NAME,
                      ],
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    });

    const byId = new Map(
      fetched.map((unit) => [unit.Id, unit.get ? unit.get({ plain: true }) : unit])
    );
    units = pageUnitIds.map((id) => byId.get(id)).filter(Boolean);
  }

  const buildOfficerPayload = async (assignment, roleName) => {
    const officerUser = assignment?.user || null;
    if (!officerUser) return null;
    return {
      Id: officerUser.Id,
      firstName: await userService.decryptFieldIfEncrypted(officerUser.firstName),
      lastName: await userService.decryptFieldIfEncrypted(officerUser.lastName),
      name: await userService.decryptFieldIfEncrypted(officerUser.name),
      email: await userService.decryptFieldIfEncrypted(officerUser.email),
      phoneNumber: await userService.decryptFieldIfEncrypted(
        officerUser.phoneNumber
      ),
      username: await userService.decryptFieldIfEncrypted(officerUser.username),
      roleName,
      assignmentId: assignment.Id,
      assignedAt: assignment.createdAt,
    };
  };

  const data = await Promise.all(
    units.map(async (plain) => {
      const assignments = plain.userProjects || [];
      const foAssignment =
        assignments.find(
          (row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME
        ) || null;
      const cgoFoAssignment =
        assignments.find(
          (row) => row.user?.role?.name === CGO_FIELD_OFFICER_ROLE_NAME
        ) || null;

      const fieldOfficer = await buildOfficerPayload(
        foAssignment,
        FIELD_OFFICER_ROLE_NAME
      );
      const cgoFieldOfficer = await buildOfficerPayload(
        cgoFoAssignment,
        CGO_FIELD_OFFICER_ROLE_NAME
      );

      return {
        Id: plain.Id,
        titleOrProjectName: plain.titleOrProjectName,
        unitCode: plain.unitCode,
        fieldOfficerAssigned: Boolean(fieldOfficer),
        fieldOfficer,
        cgoFieldOfficerAssigned: Boolean(cgoFieldOfficer),
        cgoFieldOfficer,
      };
    })
  );

  return {
    projectId,
    data,
    pagination: {
      total: count,
      page: pageNum,
      size: sizeNum,
      totalPages: Math.ceil(count / sizeNum) || 0,
    },
  };
};

/**
 * Paginated active unit assignments for a user.
 * Returns unit Id / titleOrProjectName / unitCode only.
 */
const getAssignedUnitsForUser = async ({
  userId,
  page = 1,
  limit = 20,
} = {}) => {
  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  const user = await db.users.findByPk(userId, { attributes: ["Id"] });
  if (!user) {
    const error = new Error("User not found");
    error.statusCode = 404;
    throw error;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 20);
  const offset = (pageNum - 1) * limitNum;

  // Lazy require: shared with the mobile APIs so counts match /mobile/stateDashboard.
  const { getCgoProjectScope } = require("./mobileService");
  const projectScope = await getCgoProjectScope(userId);

  const { count, rows } = await db.userProjects.findAndCountAll({
    where: {
      userId,
      isActive: true,
    },
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        required: true,
        attributes: ["Id", "titleOrProjectName", "unitCode"],
        // Same scope as the mobile APIs: exclude dropped units, MSDP projects,
        // and projects outside the user's CGO scope.
        where: {
          [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }],
        },
        include: [
          {
            model: db.projects,
            as: "project",
            required: true,
            attributes: [],
            where: projectScope.where,
          },
        ],
      },
    ],
    order: [
      [{ model: db.projectUnitDetails, as: "unitDetails" }, "titleOrProjectName", "ASC"],
      [{ model: db.projectUnitDetails, as: "unitDetails" }, "unitCode", "ASC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
    col: "Id",
  });

  return {
    userId,
    data: rows.map((row) => {
      const unit = row.unitDetails || {};
      return {
        Id: unit.Id,
        titleOrProjectName: unit.titleOrProjectName,
        unitCode: unit.unitCode,
      };
    }),
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};

/**
 * Same eligible Nigrani unit set as getProjectUnitsForProjects, optionally
 * restricted per project via projectsToUnits (explicit projectIds path only).
 * Missing project keys keep all units; present keys use only listed unit ids.
 */
const getAssignOfficerUnitIds = async (
  projectIds,
  projectsToUnits = {},
  transaction
) => {
  if (!projectIds.length) {
    return { allUnitIds: [], eligibleUnitIds: [] };
  }

  const mappedEntries = Object.entries(projectsToUnits || {}).filter(([projectId]) =>
    projectIds.includes(projectId)
  );

  if (mappedEntries.length === 0) {
    return getProjectUnitsForProjects(projectIds, transaction);
  }

  for (const [projectId, unitIds] of mappedEntries) {
    if (!Array.isArray(unitIds)) {
      const error = new Error(
        `projectsToUnits["${projectId}"] must be an array of unit ids`
      );
      error.statusCode = 400;
      throw error;
    }

    const requestedUnitIds = [...new Set(unitIds.filter(Boolean))];
    if (requestedUnitIds.length === 0) {
      continue;
    }

    const foundUnits = await db.projectUnitDetails.findAll({
      where: {
        Id: { [Op.in]: requestedUnitIds },
        projectId,
      },
      attributes: ["Id"],
      transaction,
    });

    if (foundUnits.length !== requestedUnitIds.length) {
      const foundIds = new Set(foundUnits.map((unit) => unit.Id));
      const missingIds = requestedUnitIds.filter((id) => !foundIds.has(id));
      const error = new Error(
        `Unit(s) not found under project ${projectId}: ${missingIds.join(", ")}`
      );
      error.statusCode = 400;
      throw error;
    }
  }

  const allUnits = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      isNigrani: 1,
    },
    attributes: ["Id", "projectId", "droppedUnit", "noOfUnitsTobedropped", "isDeleted"],
    transaction,
  });

  const unitsByProjectId = new Map();
  for (const unit of allUnits) {
    if (!unitsByProjectId.has(unit.projectId)) {
      unitsByProjectId.set(unit.projectId, []);
    }
    unitsByProjectId.get(unit.projectId).push(unit);
  }

  const allUnitIds = [];
  const eligibleUnitIds = [];

  for (const projectId of projectIds) {
    const projectUnits = unitsByProjectId.get(projectId) || [];
    const hasMappedUnits = Object.prototype.hasOwnProperty.call(
      projectsToUnits,
      projectId
    );
    const allowedUnitIds = hasMappedUnits
      ? new Set((projectsToUnits[projectId] || []).filter(Boolean))
      : null;

    for (const unit of projectUnits) {
      if (allowedUnitIds && !allowedUnitIds.has(unit.Id)) {
        continue;
      }
      allUnitIds.push(unit.Id);
      if (
        (unit.droppedUnit == null || Number(unit.droppedUnit) <= 0) &&
        Number(unit.noOfUnitsTobedropped || 0) <= 0 &&
        (unit.isDeleted == null || unit.isDeleted === 0)
      ) {
        eligibleUnitIds.push(unit.Id);
      }
    }
  }

  return { allUnitIds, eligibleUnitIds };
};

const deactivateAssignmentsForUserOnUnits = async (userId, unitIds, transaction) => {
  if (!userId || !unitIds.length) {
    return 0;
  }

  const [affectedCount] = await db.userProjects.update(
    { isActive: false },
    {
      where: {
        userId,
        projectId: { [Op.in]: unitIds },
        isActive: true,
      },
      transaction,
    }
  );

  return Number(affectedCount || 0);
};

const deactivateAssignmentsForUsersOnUnits = async (userIds, unitIds, transaction) => {
  if (!userIds.length || !unitIds.length) {
    return 0;
  }

  const [affectedCount] = await db.userProjects.update(
    { isActive: false },
    {
      where: {
        userId: { [Op.in]: userIds },
        projectId: { [Op.in]: unitIds },
        isActive: true,
      },
      transaction,
    }
  );

  return Number(affectedCount || 0);
};

const createAssignmentsForUserOnUnits = async ({
  userId,
  unitIds,
  remarks,
  transaction,
}) => {
  if (!unitIds.length) {
    return [];
  }

  const statusMap = await getUnitAssignmentStatusMap(unitIds, transaction);

  return db.userProjects.bulkCreate(
    unitIds.map((unitId) => ({
      userId,
      projectId: unitId,
      ...unitAssignmentStatusFields(statusMap, unitId),
      isActive: true,
      remarks: remarks ?? null,
    })),
    { transaction, returning: true }
  );
};

const assignOfficer = async ({
  projectIds,
  userId,
  remarks,
  projectsToUnits = {},
  actorId = null,
  transaction: externalTransaction = null,
}) => {
  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  if (
    projectsToUnits !== undefined &&
    projectsToUnits !== null &&
    (typeof projectsToUnits !== "object" || Array.isArray(projectsToUnits))
  ) {
    const error = new Error("projectsToUnits must be an object");
    error.statusCode = 400;
    throw error;
  }

  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];
  const hasExplicitProjects = ids.length > 0;
  const ownsTransaction = !externalTransaction;
  const transaction = externalTransaction || (await db.sequelize.transaction());

  try {
    const targetUser = await db.users.findByPk(userId, {
      attributes: ["Id", "stateId", "districtId", "cgoId"],
      include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      transaction,
    });

    if (!targetUser) {
      const error = new Error("User not found");
      error.statusCode = 404;
      throw error;
    }

    const targetRoleName = targetUser.role?.name;
    if (!ASSIGNABLE_OFFICER_ROLE_NAMES.includes(targetRoleName)) {
      const error = new Error(
        "User must have one of these roles: Field Officer, District Officer, State Officer, CGO Field Officer, CGO District Officer, CGO State Officer"
      );
      error.statusCode = 400;
      throw error;
    }

    const requireCgo = isCgoAssignableOfficerRole(targetRoleName);
    const targetCgoId = targetUser.cgoId || null;

    let projectIdsToUse = ids;
    if (hasExplicitProjects) {
      const foundProjects = await projects.findAll({
        where: { Id: { [Op.in]: ids } },
        attributes: ["Id", "cgoId"],
        transaction,
      });

      if (foundProjects.length !== ids.length) {
        const foundIds = new Set(foundProjects.map((project) => project.Id));
        const missingIds = ids.filter((id) => !foundIds.has(id));
        const error = new Error(
          `Project not found for Id(s): ${missingIds.join(", ")}`
        );
        error.statusCode = 404;
        throw error;
      }

      projectIdsToUse = foundProjects
        .filter((project) =>
          requireCgo
            ? targetCgoId != null && project.cgoId === targetCgoId
            : project.cgoId == null
        )
        .map((project) => project.Id);
    } else {
      const scopeCgo = { requireCgo, cgoId: targetCgoId };

      if (
        targetRoleName === STATE_OFFICER_ROLE_NAME ||
        targetRoleName === CGO_STATE_OFFICER_ROLE_NAME
      ) {
        projectIdsToUse = await getEligibleProjectIdsByScope(
          { stateId: targetUser.stateId, ...scopeCgo },
          transaction
        );
      } else if (
        targetRoleName === DISTRICT_OFFICER_ROLE_NAME ||
        targetRoleName === FIELD_OFFICER_ROLE_NAME ||
        targetRoleName === CGO_DISTRICT_OFFICER_ROLE_NAME ||
        targetRoleName === CGO_FIELD_OFFICER_ROLE_NAME
      ) {
        projectIdsToUse = await getEligibleProjectIdsByScope(
          { districtId: targetUser.districtId, ...scopeCgo },
          transaction
        );
      } else {
        const skippedResult = {
          userId,
          projectIds: [],
          deactivatedCount: 0,
          createdCount: 0,
          assignments: [],
          skipped: true,
        };

        if (ownsTransaction) {
          await transaction.commit();
        }

        return skippedResult;
      }
    }

    const { allUnitIds, eligibleUnitIds } = await getAssignOfficerUnitIds(
      projectIdsToUse,
      hasExplicitProjects ? projectsToUnits || {} : {},
      transaction
    );

    let deactivatedCount = 0;
    if (isFieldOfficerAssignableRole(targetRoleName)) {
      deactivatedCount = await softDeleteFieldOfficerAssignmentsForUnits(
        allUnitIds,
        transaction
      );
    } else {
      deactivatedCount = await deactivateAssignmentsForUserOnUnits(
        userId,
        allUnitIds,
        transaction
      );
    }

    const created = await createAssignmentsForUserOnUnits({
      userId,
      unitIds: eligibleUnitIds,
      remarks,
      transaction,
    });

    if (ownsTransaction) {
      await transaction.commit();
      await Promise.all([
        ...projectIdsToUse.map((id) => invalidateProjectCache(id)),
        redisService.delPattern("pms:users:*"),
      ]);
    }

    return {
      userId,
      projectIds: projectIdsToUse,
      deactivatedCount,
      createdCount: created.length,
      assignments: created,
    };
  } catch (error) {
    if (ownsTransaction) {
      await transaction.rollback();
    }
    throw error;
  }
};

const removeOfficers = async ({ projectIds, userIds }) => {
  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];
  const officerUserIds = Array.isArray(userIds)
    ? [...new Set(userIds.filter(Boolean))]
    : [];

  if (!ids.length) {
    const error = new Error("projectIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  if (!officerUserIds.length) {
    const error = new Error("userIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();

  try {
    const foundProjects = await projects.findAll({
      where: { Id: { [Op.in]: ids } },
      attributes: ["Id"],
      transaction,
    });

    if (foundProjects.length !== ids.length) {
      const foundIdSet = new Set(foundProjects.map((project) => project.Id));
      const missingIds = ids.filter((id) => !foundIdSet.has(id));
      const error = new Error(
        `Project not found for Id(s): ${missingIds.join(", ")}`
      );
      error.statusCode = 404;
      throw error;
    }

    const { eligibleUnitIds } = await getProjectUnitsForProjects(ids, transaction);

    const deactivatedCount = await deactivateAssignmentsForUsersOnUnits(
      officerUserIds,
      eligibleUnitIds,
      transaction
    );

    await transaction.commit();
    await Promise.all(ids.map((id) => invalidateProjectCache(id)));

    return {
      projectIds: ids,
      userIds: officerUserIds,
      deactivatedCount,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const removeFieldOfficerAssignmentsForProject = async (projectId) => {
  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  const project = await projects.findByPk(projectId, {
    attributes: ["Id"],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  const transaction = await db.sequelize.transaction();
  try {
    const units = await db.projectUnitDetails.findAll({
      where: { projectId },
      attributes: ["Id"],
      transaction,
    });
    const unitIds = units.map((unit) => unit.Id);
    const deactivatedCount = await softDeleteFieldOfficerAssignmentsForUnits(
      unitIds,
      transaction
    );

    await transaction.commit();
    await Promise.all([
      invalidateProjectCache(projectId),
      redisService.delPattern("pms:users:*"),
    ]);

    return {
      projectId,
      unitIds,
      deactivatedCount,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const removeFieldOfficerAssignmentsForUnit = async (unitId) => {
  if (!unitId) {
    const error = new Error("unitId is required");
    error.statusCode = 400;
    throw error;
  }

  const unit = await db.projectUnitDetails.findByPk(unitId, {
    attributes: ["Id", "projectId"],
  });
  if (!unit) {
    const error = new Error("Unit not found");
    error.statusCode = 404;
    throw error;
  }

  const transaction = await db.sequelize.transaction();
  try {
    const deactivatedCount = await softDeleteFieldOfficerAssignmentsForUnits(
      [unitId],
      transaction
    );

    await transaction.commit();
    await Promise.all([
      unit.projectId ? invalidateProjectCache(unit.projectId) : Promise.resolve(),
      redisService.delPattern("pms:users:*"),
    ]);

    return {
      unitId,
      projectId: unit.projectId,
      deactivatedCount,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const assignFieldOfficer = async ({ projectIds, userId, remarks, actorId = null }) => {
  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];

  if (ids.length === 0) {
    const error = new Error("projectIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();

  try {
    const result = await syncFieldOfficerUnitAssignments({
      projectIds: ids,
      userId,
      remarks,
      transaction,
    });

    await transaction.commit();
    await Promise.all(ids.map((id) => invalidateProjectCache(id)));

    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const editFieldOfficer = async ({ projectId, userId, remarks, actorId = null }) => {
  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();

  try {
    const result = await syncFieldOfficerUnitAssignments({
      projectIds: [projectId],
      userId,
      remarks,
      transaction,
    });

    await transaction.commit();
    await invalidateProjectCache(projectId);

    return result;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const getProjectAssignments = async (projectIds) => {
  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];

  if (ids.length === 0) {
    const error = new Error("projectIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  const foundProjects = await projects.findAll({
    where: { Id: { [Op.in]: ids } },
    attributes: ["Id"],
  });

  if (foundProjects.length !== ids.length) {
    const foundIds = new Set(foundProjects.map((project) => project.Id));
    const missingIds = ids.filter((id) => !foundIds.has(id));
    const error = new Error(
      `Project not found for Id(s): ${missingIds.join(", ")}`
    );
    error.statusCode = 404;
    throw error;
  }

  const projectUnits = await db.projectUnitDetails.findAll({
    where: { projectId: { [Op.in]: ids } },
    attributes: ["Id", "projectId"],
  });

  const unitIdToProjectId = new Map(
    projectUnits.map((unit) => [unit.Id, unit.projectId])
  );
  const unitIds = projectUnits.map((unit) => unit.Id);

  if (unitIds.length === 0) {
    return ids.map((projectId) => ({
      projectId,
      assignments: [],
    }));
  }

  const assignments = await db.userProjects.findAll({
    where: {
      projectId: { [Op.in]: unitIds },
      isActive: true,
    },
    include: [
      {
        model: db.users,
        attributes: ["Id", "email", "phoneNumber", "username", "firstName", "lastName"],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    order: [["createdAt", "DESC"]],
  });

  const mappedAssignments = await Promise.all(
    assignments.map(async (row) => {
      const plain = row.get ? row.get({ plain: true }) : row;
      const user = plain.user || {};

      return {
        Id: plain.Id,
        userId: plain.userId,
        projectId: unitIdToProjectId.get(plain.projectId),
        projectUnitId: plain.projectId,
        status: plain.status,
        remarks: plain.remarks,
        createdAt: plain.createdAt,
        updatedAt: plain.updatedAt,
        user: {
          Id: user.Id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: await userService.decryptFieldIfEncrypted(user.email),
          phone: await userService.decryptFieldIfEncrypted(user.phoneNumber),
          username: await userService.decryptFieldIfEncrypted(user.username),
          address: null,
          roleName: await userService.decryptFieldIfEncrypted(user.role?.name),
        },
      };
    })
  );

  const assignmentsByProjectId = new Map(ids.map((id) => [id, []]));
  for (const assignment of mappedAssignments) {
    assignmentsByProjectId.get(assignment.projectId)?.push(assignment);
  }

  return ids.map((projectId) => ({
    projectId,
    assignments: assignmentsByProjectId.get(projectId) || [],
  }));
};

const getAssignmentsForUser = async ({ userId, page = 1, size = 10 }) => {
  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.max(1, parseInt(size, 10) || 10);
  const offset = (pageNum - 1) * sizeNum;

  const { count, rows } = await db.userProjects.findAndCountAll({
    where: {
      userId,
      isActive: true,
    },
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        attributes: ["Id", "projectId", "unitId", "unitCode", "titleOrProjectName"],
        include: [
          {
            model: db.projects,
            as: "project",
            attributes: ["Id", "projectName", "projectUniqueId"],
          },
        ],
      },
    ],
    order: [["createdAt", "DESC"]],
    limit: sizeNum,
    offset,
  });

  const assignments = rows.map((row) => {
    const plain = row.get ? row.get({ plain: true }) : row;
    const unit = plain.unitDetails || {};
    const project = unit.project || {};

    return {
      Id: plain.Id,
      userId: plain.userId,
      projectUnitId: plain.projectId,
      projectId: project.Id || unit.projectId || null,
      projectName: project.projectName || null,
      projectUniqueId: project.projectUniqueId || null,
      projectUnitDetails: unit || null,
    };
  });

  return {
    assignments,
    page: pageNum,
    size: sizeNum,
    total: count,
    totalPages: Math.ceil(count / sizeNum),
  };
};

const getProjectDynamicFields = async (
  sectorId,
  projectTypeId,
  projectSubTypeId
) => {
  const where = {
    sectorId,
    projectTypeId,
  };

  if (projectSubTypeId) {
    where.projectSubTypeId = projectSubTypeId;
  } else {
    where.projectSubTypeId = { [Op.is]: null };
  }

  return db.projectDynamicFields.findAll({
    where,
    order: [["fieldName", "ASC"]],
  });
}


/** Per-unit shares = projectFinancialDetails fields ÷ effectiveUnits.
 *  Division via decimal.js; returned as a decimal string (no rounding, no
 *  binary float noise from Number). */
const buildDerivedShareValuesFromFinancials = (financialDetails, effectiveUnits) => {
  const perEffectiveUnitShare = (value) => {
    if (value == null || value === "") return null;
    return div(value, effectiveUnits).toString();
  };
  const fin = financialDetails || {};
  return {
    centralShare: perEffectiveUnitShare(fin.centralSupport),
    stateShare: perEffectiveUnitShare(fin.stateSupport),
    topupShare: perEffectiveUnitShare(fin.topupShare),
  };
};

/**
 * Non-infra projects keep one unit row whose droppedUnit counts all dropped units. The
 * stored projectFinancialDetails already exclude the drops migrated from the old portal
 * (projects.unitDropped), but not drops approved since, so those are deducted here:
 * cost - unitCost x (droppedUnit total - projects.unitDropped), with central/state support
 * reduced in proportion. Projects without new drops get their stored values unchanged.
 * Values in lakhs; unitCost is normalised like elsewhere (< 10000 = lakhs, else rupees).
 */
const applyNonInfraNewDrops = (financials, { unitCost, droppedTotal, legacyDropped }) => {
  const newDrops = sub(D(droppedTotal || 0), D(legacyDropped || 0));
  let unitCostLakh = D(unitCost || 0);
  if (!lt(unitCostLakh, 10000)) unitCostLakh = rupeesToLakhs(unitCostLakh);
  const total = D(financials?.totalProjectCost || 0);
  if (!gt(newDrops, 0) || !gt(unitCostLakh, 0) || !gt(total, 0)) return financials;

  const deduction = mul(unitCostLakh, newDrops);
  const scaled = (value) => {
    if (value == null || value === "") return value;
    return toNumber(max(0, sub(D(value), mul(deduction, div(D(value), total)))));
  };
  return {
    ...financials,
    totalProjectCost: toNumber(max(0, sub(total, deduction))),
    centralSupport: scaled(financials.centralSupport),
    stateSupport: scaled(financials.stateSupport),
  };
};

const getProjectById = async (projectId) => {
  if (!projectId) return null;

  // Resolve the canonical project primary key ID first
  let canonicalId = null;

  // 1. Check if the provided projectId exists as projects.Id
  const projectExists = await projects.findOne({
    where: { Id: projectId },
    attributes: ["Id"]
  });

  if (projectExists) {
    canonicalId = projectExists.Id;
  } else {
    // 2. Check if it's a unitId or unitCode from projectUnitDetails
    const unitRecordByUnitId = await db.projectUnitDetails.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { unitId: projectId },
          { unitCode: projectId }
        ]
      },
      attributes: ["projectId"]
    });
    if (unitRecordByUnitId) {
      canonicalId = unitRecordByUnitId.projectId;
    } else {
      // 3. Check if it matches projectUnitDetails primary key (Id)
      const unitRecordByPk = await db.projectUnitDetails.findByPk(projectId, {
        attributes: ["projectId"]
      });
      if (unitRecordByPk) {
        canonicalId = unitRecordByPk.projectId;
      } else {
        // 4. Check if it matches projectUniqueId
        const projectByUniqueId = await projects.findOne({
          where: { projectUniqueId: projectId },
          attributes: ["Id"]
        });
        if (projectByUniqueId) {
          canonicalId = projectByUniqueId.Id;
        }
      }
    }
  }

  if (!canonicalId) return null;

  const cacheKey = `pms:project:detail:${canonicalId}`;
  const cached = await redisService.get(cacheKey);
  
  let plainResult;
  if (cached) {
    plainResult = JSON.parse(JSON.stringify(cached));
  } else {
    // Always include all relations when fetching single project
    // The three hasMany lists (milestones, funding partners, units) load in their own
    // queries (separate: true). Joined into one query, Postgres returned
    // units × milestones × partners rows, which spiked memory on large projects.
    const include = [
      { ...ALLOWED_INCLUDES.projectMilestones, separate: true },
      ALLOWED_INCLUDES.financialDetails,
      ALLOWED_INCLUDES.landDetails,
      ALLOWED_INCLUDES.contactDetails,
      ALLOWED_INCLUDES.tenderDetails,
      ALLOWED_INCLUDES.contractor,
      { ...ALLOWED_INCLUDES.fundingPartners, separate: true },
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        separate: true,
        include: [
          {
            model: db.sharingRatios,
            as: "sharingRatioDetails",
            attributes: ["central_share", "state_share"],
            required: false,
          },
        ],
      },
      ALLOWED_INCLUDES.sector,
      ALLOWED_INCLUDES.projectType,
      ALLOWED_INCLUDES.district,
      ALLOWED_INCLUDES.state,
      ALLOWED_INCLUDES.block,
      { model: db.financialYears, as: "approvalFinancialYear" },
      {
        model: db.sharingRatios,
        as: "sharingRatio",
        attributes: ["central_share", "state_share"],
        required: false,
      },
    ];

    const result = await projects.findByPk(canonicalId, {
      include,
    });

    // Fetch attachments separately (polymorphic) using the resolved project's primary key
    if (result) {
      const resolvedProjectId = result.Id;
      const projectAttachments = await db.attachments.findAll({
        where: { entityId: resolvedProjectId, entityType: "Project" },
      });
      result.dataValues.attachments = projectAttachments;
    }

    plainResult = result ? (result.get ? result.get({ plain: true }) : result) : null;

    if (plainResult) {
      // Batch fetch all unit media (gallery + Bhuvan status detection)
      if (plainResult.unitDetails?.length) {
        const unitIds = plainResult.unitDetails.map((u) => u.Id);
        const unitMediaRows = await db.sequelize.query(
          `SELECT * FROM "attachments"
           WHERE "entityId" IN (:unitIds)
           AND (
             "entityType" IN ('PROJECT_UNIT_IMAGE', 'PROJECT_UNIT_VIDEO', 'PROJECT_UNIT_AUDIO')
             OR ("entityType" = 'PROJECT_UNIT' AND "attachmentType" IN ('PHOTO1', 'PHOTO2'))
           )`,
          { replacements: { unitIds }, type: db.Sequelize.QueryTypes.SELECT }
        );
        // Index by unitId for status detection
        const mediaByUnit = {};
        for (const m of unitMediaRows) {
          if (!mediaByUnit[m.entityId]) mediaByUnit[m.entityId] = [];
          mediaByUnit[m.entityId].push(m);
        }
        for (const unit of plainResult.unitDetails) {
          unit.attachments = mediaByUnit[unit.Id] || [];
        }
        // Gallery field: all unit media flat (frontend reads this to show photos/audio/video)
        plainResult.unitMedia = unitMediaRows;
      }

      if (plainResult.unitDetails?.length) {
        for (const unit of plainResult.unitDetails) {
          unit.sharingRatio = await resolveUnitSharingRatio(unit);
          delete unit.sharingRatioDetails;
          applyUnitDisplayFallbacks(unit, plainResult);
          enrichUnitWorkStatus(unit, plainResult);
        }
      }
      await redisService.set(cacheKey, plainResult, 600);
    }
  }

  if (plainResult) {
    if (
      Number(plainResult.isPmjvk) === 0 &&
      String(plainResult.infrastructureType || "").toLowerCase() === "infra" &&
      plainResult.unitDetails?.length
    ) {
      const unitIds = plainResult.unitDetails.map((unit) => unit.Id);
      const statusHistory = await db.qprPhysicalStatusHistory.findAll({
        where: { unitId: { [Op.in]: unitIds } },
        attributes: ["unitId", "toStatus", "changedAt", "Id"],
        order: [["changedAt", "DESC"], ["Id", "DESC"]],
        raw: true,
      });
      const latestStatusByUnit = new Map();
      for (const history of statusHistory) {
        if (!latestStatusByUnit.has(history.unitId)) {
          latestStatusByUnit.set(history.unitId, history.toStatus);
        }
      }
      for (const unit of plainResult.unitDetails) {
        const latestStatus = latestStatusByUnit.get(unit.Id);
        if (latestStatus) {
          Object.assign(unit, getQprUnitStatusCounters(latestStatus));
        }
      }
    }

    if (plainResult.unitDetails?.length) {
      for (const unit of plainResult.unitDetails) {
        enrichUnitWorkStatus(unit, plainResult);
      }
    }
    if (
      String(plainResult.infrastructureType || "").toLowerCase() === "non-infra"
    ) {
      const latestProgress = await db.qprNonInfraProgressHistory.findOne({
        where: { projectId: canonicalId },
        attributes: ["notStarted", "workStarted", "completed", "functional"],
        order: [["updatedAt", "DESC"], ["Id", "DESC"]],
        raw: true,
      });
      const liveStatusCounts = getNonInfraLiveStatusCounts(
        plainResult,
        plainResult.unitDetails || [],
        latestProgress
      );
      plainResult.unitsCompleted = liveStatusCounts.Completed;
      plainResult.unitsFunctional = liveStatusCounts.Functional;
      plainResult.workInProgressUnits = liveStatusCounts.WIP;
      plainResult.unitsNotStarted = liveStatusCounts.NotStarted;
      plainResult.unitStatusCounts = {
        Completed: liveStatusCounts.Completed,
        Functional: liveStatusCounts.Functional,
        WIP: liveStatusCounts.WIP,
        "Not Started": liveStatusCounts.NotStarted,
      };
      const isProjectLookup =
        String(projectId) === String(canonicalId) ||
        String(projectId) === String(plainResult.projectUniqueId);
      if (isProjectLookup) {
        plainResult.unitDetails = [];
        plainResult.unitMedia = [];
        plainResult.matchedUnit = null;
      }
    }
    await applyProjectDisplayFallbacks(plainResult, { matchedUnitId: projectId });
    const overallUnitStatus = resolveOverallUnitStatus(
      plainResult,
      plainResult.unitDetails || []
    );
    if (!plainResult.status || overallUnitStatus === "Functional") {
      plainResult.status = overallUnitStatus;
    }

    // Same effectiveUnits / derivedShareValues as /unit-attachments.
    // Computed after cache load so values stay live vs financial/drop changes.
    const ucShareSummary = await getUcShareSummariesByProjectId([canonicalId]);
    const effectiveUnits = ucShareSummary.get(canonicalId)?.effectiveUnits ?? 0;
    plainResult.effectiveUnits = effectiveUnits;
    const derivedShareValues = buildDerivedShareValuesFromFinancials(
      plainResult.financialDetails,
      effectiveUnits
    );
    if (plainResult.unitDetails?.length) {
      for (const unit of plainResult.unitDetails) {
        unit.derivedShareValues = derivedShareValues;
      }
    }
    if (plainResult.matchedUnit) {
      plainResult.matchedUnit.derivedShareValues = derivedShareValues;
    }
  }

  return plainResult;
};

const firstNonEmptyText = (...values) => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return null;
};

const composeGeoAddress = (unit, project) => {
  const parts = [
    firstNonEmptyText(
      unit.blockTownName,
      unit.block?.name,
      project?.blockTownName,
      project?.block?.name
    ),
    firstNonEmptyText(
      unit.district?.districtName,
      unit.district?.name,
      project?.districtName,
      project?.district?.districtName,
      project?.district?.name
    ),
    firstNonEmptyText(unit.state?.name, project?.stateName, project?.state?.name),
  ].filter(Boolean);

  return parts.length ? parts.join(", ") : null;
};

const formatProjectSharingRatio = (sharingRatio) => {
  if (!sharingRatio) return null;
  const central = Number(sharingRatio.central_share);
  const stateShare = Number(sharingRatio.state_share);
  if (!Number.isFinite(central) || !Number.isFinite(stateShare)) return null;

  const total = central + stateShare;
  if (!total) return null;

  const centralPct = Math.round((central / total) * 100);
  const statePct = Math.round((stateShare / total) * 100);
  return `${centralPct}:${statePct}`;
};

const lookupStateSharingRatio = async (project) => {
  const stateId =
    project?.stateId ||
    project?.state?.Id ||
    project?.district?.stateId ||
    project?.district?.state?.Id;
  if (!stateId) return null;

  return db.sharingRatios.findOne({
    where: { state_id: stateId },
    attributes: ["central_share", "state_share"],
    raw: true,
  });
};

const resolveProjectSharingRatio = async (project) => {
  if (!project) return null;
  const sharingRatioRecord =
    project.sharingRatio || (await lookupStateSharingRatio(project));
  return formatProjectSharingRatio(sharingRatioRecord);
};

/* Same as project: joined ratio row, else state default from the unit's own state only. */
const resolveUnitSharingRatio = async (unit) => {
  if (!unit) return null;
  if (unit.sharingRatioDetails) {
    return formatProjectSharingRatio(unit.sharingRatioDetails);
  }
  return formatProjectSharingRatio(await lookupStateSharingRatio(unit));
};

const applyUnitDisplayFallbacks = (unit, project) => {
  if (!unit) return unit;

  const geoAddress = composeGeoAddress(unit, project);
  const resolvedAddress = firstNonEmptyText(
    unit.completeAddress12092025,
    unit.completeAddress,
    unit.address,
    project?.address,
    geoAddress
  );

  if (!firstNonEmptyText(unit.address)) {
    unit.address = resolvedAddress;
  }
  if (!firstNonEmptyText(unit.completeAddress)) {
    unit.completeAddress = resolvedAddress;
  }

  if (!firstNonEmptyText(unit.blockTownName)) {
    unit.blockTownName = firstNonEmptyText(
      unit.block?.name,
      project?.blockTownName,
      project?.block?.name
    );
  }

  if (!firstNonEmptyText(unit.proposingDeptName)) {
    unit.proposingDeptName = firstNonEmptyText(
      unit.organization,
      unit.departmentName,
      unit.nameOfTheExecutingDepartment,
      project?.proposingDeptName
    );
  }

  if (!firstNonEmptyText(unit.departmentName)) {
    unit.departmentName = firstNonEmptyText(
      unit.proposingDeptName,
      unit.organization,
      unit.nameOfTheExecutingDepartment,
      project?.proposingDeptName
    );
  }

  if (!firstNonEmptyText(unit.nameOfTheExecutingDepartment)) {
    unit.nameOfTheExecutingDepartment = firstNonEmptyText(
      unit.organization,
      unit.departmentName,
      unit.proposingDeptName,
      project?.proposingDeptName
    );
  }

  if (unit.pincode == null || unit.pincode === "") {
    unit.pincode = project?.pincode ?? unit.pincode;
  }

  if (!firstNonEmptyText(unit.titleOrProjectName)) {
    unit.titleOrProjectName = project?.projectName ?? null;
  }

  if (!firstNonEmptyText(unit.beneficiaryDetail)) {
    unit.beneficiaryDetail = project?.beneficiaryDetail ?? null;
  }

  if (unit.likelyNoBeneficiariesProposedFacility == null) {
    unit.likelyNoBeneficiariesProposedFacility =
      project?.likelyNumberOfBeneficaries ?? null;
  }

  if (unit.likelyNoEmploymentGeneratedFromProposed == null) {
    unit.likelyNoEmploymentGeneratedFromProposed =
      project?.likelyNumberOfEmployeementGenerated ?? null;
  }

  if (unit.whetherLandAvailable == null) {
    unit.whetherLandAvailable = project?.whetherLandAvailable ?? null;
  }

  if (!unit.projectDurationMonths && project?.projectDurationMonths) {
    unit.projectDurationMonths = project.projectDurationMonths;
  }

  if (!firstNonEmptyText(unit.projectDuration)) {
    unit.projectDuration =
      unit.projectDurationMonths != null
        ? String(unit.projectDurationMonths)
        : project?.projectDurationMonths != null
          ? String(project.projectDurationMonths)
          : null;
  }

  if (!unit.expectedDateOfCompletion) {
    unit.expectedDateOfCompletion =
      project?.expectedCompletionDate || project?.projectEndDate || null;
  }

  if (!firstNonEmptyText(unit.femaleCentricProjects)) {
    unit.femaleCentricProjects = project?.whetherGirlsCentric ?? null;
  }

  if (!firstNonEmptyText(unit.typeString)) {
    unit.typeString = firstNonEmptyText(
      project?.typeString,
      project?.infrastructureType
    );
  }

  if (!firstNonEmptyText(unit.stateOfWork)) {
    unit.stateOfWork = firstNonEmptyText(
      project?.status,
      project?.currentLevelStatus
    );
  }

  for (const field of [
    "stateRemarks",
    "stateDeptRemarks",
    "momaRemarks",
    "pmuRemarks",
    "scRemarks",
  ]) {
    if (!firstNonEmptyText(unit[field])) {
      unit[field] = project?.[field] ?? null;
    }
  }

  if (unit.noOfUnitsFunctional == null) {
    unit.noOfUnitsFunctional = project?.unitsFunctional ?? null;
  }

  if (unit.noOfUnitsCompletedNotFunctional == null) {
    unit.noOfUnitsCompletedNotFunctional =
      project?.completedNotFunctionalUnits ?? null;
  }

  return unit;
};

const mapUnitAttachmentInstance = (att) => {
  if (!att) return null;
  return {
    Id: att.Id,
    entityId: att.entityId,
    entityType: att.entityType,
    attachmentType: att.attachmentType,
    name: att.name,
    path: att.path,
    progress: att.progress ?? null,
    remarks: att.remarks ?? null,
    status: att.status ?? null,
    createdBy: att.createdBy ?? null,
    updatedBy: att.updatedBy ?? null,
    createdAt: att.createdAt ?? null,
    updatedAt: att.updatedAt ?? null,
  };
};

const UNIT_MEDIA_ENTITY_TYPES = [
  "PROJECT_UNIT",
  "PROJECT_UNIT_IMAGE",
  "PROJECT_UNIT_VIDEO",
  "PROJECT_UNIT_AUDIO",
];

const fetchMatchedUnitAttachments = async (unitId) => {
  if (!unitId) return [];

  const rows = await db.attachments.findAll({
    where: {
      entityId: unitId,
      entityType: { [Op.in]: UNIT_MEDIA_ENTITY_TYPES },
    },
    attributes: [
      "Id",
      "entityId",
      "entityType",
      "attachmentType",
      "name",
      "path",
      "progress",
      "remarks",
      "status",
      "createdBy",
      "updatedBy",
      "createdAt",
      "updatedAt",
    ],
    order: [["createdAt", "DESC"]],
  });

  return rows
    .map((row) => mapUnitAttachmentInstance(row.get ? row.get({ plain: true }) : row))
    .filter(Boolean);
};

const applyProjectDisplayFallbacks = async (plainProject, { matchedUnitId = null } = {}) => {
  if (!plainProject) return plainProject;

  const unitDetails = plainProject.unitDetails || [];
  let matchedUnit = null;

  if (plainProject.unitsFunctional == null && unitDetails.length > 0) {
    let functionalUnits = 0;
    let hasFunctionalData = false;

    for (const unit of unitDetails) {
      if (unit.isDeleted != null && Number(unit.isDeleted) !== 0) continue;
      if (unit.noOfUnitsFunctional == null || unit.noOfUnitsFunctional === "") {
        continue;
      }

      const count = Number(unit.noOfUnitsFunctional);
      if (!Number.isFinite(count)) continue;

      functionalUnits += count;
      hasFunctionalData = true;
    }

    if (hasFunctionalData) {
      plainProject.unitsFunctional = functionalUnits;
    }
  }

  if (unitDetails.length > 0) {
    if (matchedUnitId) {
      matchedUnit = unitDetails.find(
        (unit) =>
          (unit.unitId && unit.unitId === matchedUnitId) ||
          (unit.unitCode && unit.unitCode === matchedUnitId) ||
          (unit.Id && unit.Id === matchedUnitId)
      );
    }

    const fallbackUnit = matchedUnit || unitDetails[0];

    if (fallbackUnit) {
      if (!plainProject.projectName) {
        plainProject.projectName = fallbackUnit.titleOrProjectName || null;
      }
      if (!plainProject.address) {
        plainProject.address =
          fallbackUnit.completeAddress12092025 ||
          fallbackUnit.completeAddress ||
          fallbackUnit.address ||
          null;
      }
      if (!plainProject.pincode) {
        plainProject.pincode = fallbackUnit.pincode || null;
      }
      if (!plainProject.lat) plainProject.lat = fallbackUnit.lat || null;
      if (!plainProject.lng) plainProject.lng = fallbackUnit.lng || null;
      if (!plainProject.blockTownName) {
        plainProject.blockTownName =
          fallbackUnit.blockTownName ||
          (fallbackUnit.block && fallbackUnit.block.name) ||
          null;
      }
      if (!plainProject.districtName) {
        plainProject.districtName =
          fallbackUnit.unitDistrictName ||
          (fallbackUnit.district && fallbackUnit.district.name) ||
          null;
      }
      if (!plainProject.stateName) {
        plainProject.stateName =
          fallbackUnit.unitStateName ||
          (fallbackUnit.state && fallbackUnit.state.name) ||
          null;
      }
      if (!plainProject.proposingDeptName) {
        plainProject.proposingDeptName =
          fallbackUnit.proposingDeptName ||
          fallbackUnit.organization ||
          fallbackUnit.departmentName ||
          null;
      }
      if (!plainProject.unit_cost) {
        plainProject.unit_cost = toNumberOrNull(fallbackUnit.unitCost);
      }
      if (!plainProject.projectDurationMonths) {
        plainProject.projectDurationMonths =
          fallbackUnit.projectDurationMonths ||
          (fallbackUnit.projectDuration
            ? parseInt(fallbackUnit.projectDuration, 10)
            : null);
      }
      if (!plainProject.expectedCompletionDate) {
        plainProject.expectedCompletionDate =
          fallbackUnit.expectedDateOfCompletion || null;
      }
      if (
        plainProject.whetherNewProject === null ||
        plainProject.whetherNewProject === undefined
      ) {
        plainProject.whetherNewProject = fallbackUnit.whetherNewProject ?? null;
      }
      if (
        plainProject.whetherLandAvailable === null ||
        plainProject.whetherLandAvailable === undefined
      ) {
        plainProject.whetherLandAvailable =
          fallbackUnit.whetherLandAvailable ?? null;
      }
      if (!plainProject.status) {
        const derivedWorkStatus = resolveProjectWorkStatus(plainProject);
        plainProject.status =
          derivedWorkStatus ||
          fallbackUnit.stateOfWork ||
          plainProject.currentLevelStatus ||
          null;
      }
    }
  }

  if (!plainProject.districtName && plainProject.district) {
    plainProject.districtName =
      plainProject.district.districtName || plainProject.district.name || null;
  }
  if (!plainProject.stateName && plainProject.state) {
    plainProject.stateName = plainProject.state.name || null;
  }
  if (!plainProject.blockTownName && plainProject.block) {
    plainProject.blockTownName = plainProject.block.name || null;
  }
  if (!plainProject.year && plainProject.approvalFinancialYear) {
    plainProject.year = plainProject.approvalFinancialYear.value || null;
  }
  if (!plainProject.unitCount) {
    if (unitDetails.length > 0) {
      const nonDroppedCount = unitDetails.filter(
        u => !u.droppedUnit || Number(u.droppedUnit) === 0
      ).length;
      if (nonDroppedCount > 0) {
        plainProject.unitCount = nonDroppedCount;
      } else {
        // All unit rows are legacy aggregate rows (droppedUnit > 0 on every row).
        // Fall back to project-level nUnits - droppedUnitsNumber instead of
        // treating the entire unit count as 0.
        const sanctioned = plainProject.nUnits ? parseFloat(plainProject.nUnits) : null;
        const dropped = parseFloat(plainProject.droppedUnitsNumber) || 0;
        plainProject.unitCount = sanctioned != null ? Math.max(0, sanctioned - dropped) : unitDetails.length;
      }
    } else {
      const sanctioned = plainProject.nUnits ? parseFloat(plainProject.nUnits) : null;
      const dropped = parseFloat(plainProject.droppedUnitsNumber) || 0;
      plainProject.unitCount = sanctioned != null ? Math.max(0, sanctioned - dropped) : null;
    }
  }
  if (!plainProject.howManyLocations) {
    const active = plainProject.unitCount ?? (plainProject.nUnits ? parseFloat(plainProject.nUnits) : unitDetails.length);
    plainProject.howManyLocations = active != null ? String(active) : null;
  }

  plainProject.matchedUnit = matchedUnit || unitDetails[0] || null;
  if (plainProject.matchedUnit?.Id) {
    const existingAttachments = plainProject.matchedUnit.attachments;
    plainProject.matchedUnit.attachments = existingAttachments?.length
      ? existingAttachments
          .map((att) => mapUnitAttachmentInstance(att))
          .filter(Boolean)
      : await fetchMatchedUnitAttachments(plainProject.matchedUnit.Id);
  }
  return plainProject;
};

const UNIT_IMAGE_ATTACHMENT_TYPES = [
  "PHOTO1",
  "PHOTO2",
  "UNIT_PHOTO",
  "image",
];

const UNIT_MEDIA_ATTACHMENT_TYPES = [
  ...UNIT_IMAGE_ATTACHMENT_TYPES,
  "video",
  "audio",
];

const NIGRANI_IMAGE_ENTITY_TYPES = ["PROJECT_UNIT_IMAGE", "image"];
const NIGRANI_MEDIA_ENTITY_TYPES = [
  "PROJECT_UNIT_IMAGE",
  "PROJECT_UNIT_VIDEO",
  "PROJECT_UNIT_AUDIO",
  "image",
];

const isBhuvanImagePath = (path) => {
  const normalized = String(path || "").toLowerCase();
  return (
    normalized.includes("bhuvan") ||
    /\/photo[12]_/i.test(normalized) ||
    /\.(jpe?g|png|gif|webp)(\?|$)/i.test(normalized)
  );
};

const isUnitImageAttachment = (attachment) => {
  if (!attachment) return false;
  if (NIGRANI_IMAGE_ENTITY_TYPES.includes(attachment.entityType)) {
    const type = String(attachment.attachmentType || "").toLowerCase();
    return type === "image" || type === "";
  }

  const type = String(attachment.attachmentType || "").toLowerCase();
  if (
    UNIT_IMAGE_ATTACHMENT_TYPES.some(
      (imageType) => imageType.toLowerCase() === type
    )
  ) {
    return true;
  }

  // Legacy Bhuvan rows store attachmentType as PROJECT_UNIT (same as entityType).
  if (
    attachment.entityType === "PROJECT_UNIT" &&
    type === "project_unit" &&
    isBhuvanImagePath(attachment.path)
  ) {
    return true;
  }

  return false;
};

const isUnitMediaAttachment = (attachment) => {
  if (!attachment) return false;

  if (attachment.entityType === "PROJECT_UNIT_VIDEO") {
    const type = String(attachment.attachmentType || "").toLowerCase();
    return type === "video" || type === "";
  }
  if (attachment.entityType === "PROJECT_UNIT_AUDIO") {
    const type = String(attachment.attachmentType || "").toLowerCase();
    return type === "audio" || type === "";
  }

  return isUnitImageAttachment(attachment);
};

const unitImageAttachmentWhereClause = () => ({
  [Op.or]: [
    { entityType: { [Op.in]: NIGRANI_IMAGE_ENTITY_TYPES } },
    { attachmentType: { [Op.in]: UNIT_IMAGE_ATTACHMENT_TYPES } },
    {
      entityType: "PROJECT_UNIT",
      attachmentType: "PROJECT_UNIT",
    },
  ],
});

const unitMediaAttachmentWhereClause = () => ({
  [Op.or]: [
    { entityType: { [Op.in]: NIGRANI_MEDIA_ENTITY_TYPES } },
    { attachmentType: { [Op.in]: UNIT_MEDIA_ATTACHMENT_TYPES } },
    {
      entityType: "PROJECT_UNIT",
      attachmentType: "PROJECT_UNIT",
    },
  ],
});

const buildUnitEntityIdLookup = (units) => {
  const entityIdToUnitId = new Map();
  const entityIds = new Set();

  for (const unit of units) {
    entityIdToUnitId.set(unit.Id, unit.Id);
    entityIds.add(unit.Id);
    if (unit.unitCode) {
      entityIdToUnitId.set(unit.unitCode, unit.Id);
      entityIds.add(unit.unitCode);
    }
    if (unit.unitId) {
      entityIdToUnitId.set(unit.unitId, unit.Id);
      entityIds.add(unit.unitId);
    }
  }

  return { entityIdToUnitId, entityIds: [...entityIds] };
};

const resolveUnitIdsForNigraniAttachment = (
  attachment,
  units,
  projectUniqueId,
  entityIdToUnitId
) => {
  const plain =
    attachment?.get ? attachment.get({ plain: true }) : attachment;
  if (!plain) return [];

  const fromEntity = entityIdToUnitId.get(plain.entityId);
  if (fromEntity) return [fromEntity];

  const path = String(plain.path || "");
  if (!path || !projectUniqueId || !path.includes(projectUniqueId)) {
    return [];
  }

  for (const unit of units) {
    const suffix = unit.unitCode?.includes("/")
      ? unit.unitCode.split("/").slice(1).join("/")
      : null;
    if (!suffix) continue;

    const unitMarker = `${projectUniqueId}/${suffix}`;
    if (
      path.includes(unitMarker) ||
      path.includes(`${projectUniqueId}%2F${suffix}`)
    ) {
      return [unit.Id];
    }
  }

  if (units.length === 1) return [units[0].Id];

  const isProjectLevelNigraniPath =
    /\/Image\//i.test(path) ||
    (plain.entityType === "image" && plain.attachmentType === "image") ||
    plain.entityType === "PROJECT_UNIT_IMAGE";

  if (isProjectLevelNigraniPath) {
    return units.map((unit) => unit.Id);
  }

  return [];
};

const fetchUnitImageAttachmentsForProject = async ({
  units,
  projectUniqueId,
  entityIdToUnitId,
  entityIds,
}) => {
  if (!entityIds.length) return new Map();

  const whereClauses = [
    {
      entityId: { [Op.in]: entityIds },
      ...unitMediaAttachmentWhereClause(),
    },
  ];

  if (projectUniqueId) {
    whereClauses.push({
      path: { [Op.iLike]: `%${projectUniqueId}%` },
      ...unitMediaAttachmentWhereClause(),
    });
  }

  const rows = await db.attachments.findAll({
    where: { [Op.or]: whereClauses },
    attributes: [
      "Id",
      "entityId",
      "entityType",
      "attachmentType",
      "name",
      "path",
      "progress",
      "remarks",
      "status",
      "createdBy",
      "updatedBy",
      "createdAt",
      "updatedAt",
    ],
    order: [["createdAt", "DESC"], ["name", "ASC"]],
  });

  const seen = new Set();
  const attachmentsByUnitId = new Map();

  for (const row of rows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    if (!isUnitMediaAttachment(plain)) continue;
    if (seen.has(plain.Id)) continue;
    seen.add(plain.Id);

    const resolvedUnitIds = resolveUnitIdsForNigraniAttachment(
      plain,
      units,
      projectUniqueId,
      entityIdToUnitId
    );
    if (resolvedUnitIds.length === 0) continue;

    for (const unitId of resolvedUnitIds) {
      const list = attachmentsByUnitId.get(unitId) || [];
      list.push(plain);
      attachmentsByUnitId.set(unitId, list);
    }
  }

  return attachmentsByUnitId;
};

const collectUnitIdsFromNigraniAttachments = async (
  units,
  projectUniqueId,
  entityIdToUnitId,
  entityIds
) => {
  const unitIds = new Set();
  const indexed = await fetchUnitImageAttachmentsForProject({
    units,
    projectUniqueId,
    entityIdToUnitId,
    entityIds,
  });

  for (const resolvedUnitId of indexed.keys()) {
    unitIds.add(resolvedUnitId);
  }

  return unitIds;
};

const emptyOfficerHierarchy = () => ({
  stateOfficers: [],
  districtOfficers: [],
  fieldOfficers: [],
});

const resolveOfficerRoleName = (roleName, officerType = null) => {
  const normalizedRole = String(roleName || "").trim();
  if (normalizedRole) {
    const matchedRole = NIGRANI_OFFICER_ROLE_ORDER.find(
      (knownRole) => knownRole.toLowerCase() === normalizedRole.toLowerCase()
    );
    if (matchedRole) return matchedRole;
  }

  if (officerType && PROJECT_UNIT_OFFICER_TYPE_TO_ROLE[officerType]) {
    return PROJECT_UNIT_OFFICER_TYPE_TO_ROLE[officerType];
  }

  return null;
};

const ACTIVE_USER_PROJECT_WHERE = {
  [Op.or]: [{ isActive: true }, { isActive: null }],
};

const mapUserProjectToOfficerEntry = (assignment, scope) => {
  const plain = assignment?.get ? assignment.get({ plain: true }) : assignment;
  const roleName = resolveOfficerRoleName(plain.user?.role?.name);
  if (!roleName) return null;

  return {
    source: "userProjects",
    scope,
    assignmentId: plain.Id,
    userId: plain.userId,
    projectId: plain.projectId,
    status: plain.status,
    remarks: plain.remarks,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    roleName,
    user: plain.user || null,
  };
};

const mapProjectUnitOfficerToOfficerEntry = (officer) => {
  const plain = officer?.get ? officer.get({ plain: true }) : officer;
  const roleName = resolveOfficerRoleName(null, plain.officerType);
  if (!roleName) return null;

  return {
    source: "projectUnitOfficers",
    scope: "unit",
    assignmentId: plain.Id,
    userId: plain.officerId,
    projectUnitId: plain.projectUnitId,
    status: plain.isActive ? "Assigned" : "INACTIVE",
    remarks: plain.remarks,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    roleName,
    officerType: plain.officerType,
    user: plain.officer || null,
  };
};

const dedupeOfficerEntries = (entries) => {
  const seen = new Set();
  const deduped = [];

  for (const entry of entries) {
    if (!entry) continue;
    const key = `${entry.roleName}:${entry.userId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(entry);
  }

  return deduped;
};

const buildOfficerHierarchyForUnit = ({
  projectLevelAssignments = [],
  unitLevelAssignments = [],
  projectUnitOfficers = [],
  attachmentUploaders = [],
}) => {
  const entries = dedupeOfficerEntries([
    ...projectLevelAssignments
      .map((assignment) => mapUserProjectToOfficerEntry(assignment, "project"))
      .filter(Boolean),
    ...unitLevelAssignments
      .map((assignment) => mapUserProjectToOfficerEntry(assignment, "unit"))
      .filter(Boolean),
    ...projectUnitOfficers
      .map((officer) => mapProjectUnitOfficerToOfficerEntry(officer))
      .filter(Boolean),
    ...attachmentUploaders,
  ]);

  const officerHierarchy = emptyOfficerHierarchy();

  for (const entry of entries) {
    if (entry.roleName === STATE_OFFICER_ROLE_NAME) {
      officerHierarchy.stateOfficers.push(entry);
    } else if (entry.roleName === DISTRICT_OFFICER_ROLE_NAME) {
      officerHierarchy.districtOfficers.push(entry);
    } else if (entry.roleName === FIELD_OFFICER_ROLE_NAME) {
      officerHierarchy.fieldOfficers.push(entry);
    }
  }

  const officers = [
    ...officerHierarchy.stateOfficers,
    ...officerHierarchy.districtOfficers,
    ...officerHierarchy.fieldOfficers,
  ];

  return { officerHierarchy, officers };
};

const buildAssignedUsersFromOfficers = (officers, unitId) =>
  officers.map((officer) => ({
    Id: officer.assignmentId || null,
    userId: officer.userId,
    projectId: unitId,
    status: officer.status || "Assigned",
    remarks: officer.remarks || null,
    createdAt: officer.createdAt || null,
    updatedAt: officer.updatedAt || null,
    roleName: officer.roleName,
    source: officer.source,
    scope: officer.scope || "unit",
    user: officer.user || null,
  }));

const buildAttachmentUploaderOfficers = (attachments, usersById) => {
  const uploaders = new Map();

  for (const attachment of attachments) {
    if (!attachment?.createdBy || uploaders.has(attachment.createdBy)) continue;

    const user = usersById.get(attachment.createdBy);
    if (!user) continue;

    const roleName =
      resolveOfficerRoleName(user.role?.name) || FIELD_OFFICER_ROLE_NAME;

    uploaders.set(attachment.createdBy, {
      source: "attachments",
      scope: "unit",
      assignmentId: null,
      userId: attachment.createdBy,
      status: "Assigned",
      remarks: null,
      createdAt: attachment.createdAt || null,
      updatedAt: attachment.updatedAt || null,
      roleName,
      user,
    });
  }

  return [...uploaders.values()];
};

const splitUserProjectsByScope = (rows, projectId, unitIds) => {
  const unitIdSet = new Set(unitIds);
  const projectLevelAssignments = [];
  const unitLevelByUnitId = new Map();

  for (const row of rows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    if (plain.projectId === projectId) {
      projectLevelAssignments.push(row);
      continue;
    }
    if (!unitIdSet.has(plain.projectId)) continue;

    const list = unitLevelByUnitId.get(plain.projectId) || [];
    list.push(row);
    unitLevelByUnitId.set(plain.projectId, list);
  }

  return { projectLevelAssignments, unitLevelByUnitId };
};

const USER_PROJECT_OFFICER_INCLUDE = [
  {
    model: db.users,
    attributes: [
      "Id",
      "firstName",
      "lastName",
      "name",
      "username",
      "email",
      "phoneNumber",
      "designation",
    ],
    include: [{ model: db.roles, as: "role", attributes: ["name", "label"] }],
  },
];

const UNIT_WORK_STATUS_LABELS = {
  Completed: "Completed",
  Functional: "Functional",
  WIP: "Work in progress",
  NotStarted: "Not Started",
  ToBeDropped: "To be dropped",
  Dropped: "Dropped",
};

const formatUnitWorkStatusLabel = (statusKey) =>
  UNIT_WORK_STATUS_LABELS[statusKey] || statusKey;

// const resolveUnitWorkStatusKey = (unit, project = null) => {
//   const completed =
//     Number(unit.noOfUnitsCompleted || 0) +
//     Number(unit.noOfUnitsCompletedNotFunctional || 0) +
//     Number(unit.noOfUnitsFunctional || 0);
//   const wip = Number(unit.noOfUnitsWorkInProgress || 0);

  

//   // completed/WIP take priority over droppedUnit — legacy aggregate rows can have
//   // both dropped counts and active (completed/WIP) counts on the same row.
//   if (completed > 0) return "Completed";
//   if (wip > 0) return "WIP";

//   if (Number(unit.droppedUnit || 0) > 0) return "Dropped";

//   // Nigrani legacy status and geotagging flag — authoritative status from projectUnitDetails
//   const nigraniStatus = (unit.nigraniCurrentStatus || "").toLowerCase();
//   if (nigraniStatus === "completed") return "Completed";
//   if (
//     nigraniStatus === "wip" ||
//     Number(unit.isGeotagged || 0) > 0 ||
//     (unit.lat != null && unit.lng != null)  // lat/lng = field visited, consistent with getStatusAndScale
//   ) return "WIP";
//   // Bhuvan geotagging: PHOTO1/PHOTO2 attachments confirm field work started
//   const hasBhuvanPhoto = (unit.attachments || []).some(
//     (a) => a.attachmentType === "PHOTO1" || a.attachmentType === "PHOTO2"
//   );
//   if (hasBhuvanPhoto) return "WIP";

//   if (project && completed === 0 && wip === 0) {
//     const projectCompleted =
//       Number(project.unitsCompleted || 0) +
//       Number(project.unitsFunctional || 0) +
//       Number(project.completedFunctionalUnits || 0) +
//       Number(project.completedNotFunctionalUnits || 0);
//     const projectWip = Number(project.workInProgressUnits || 0);
//     if (projectCompleted > 0) return "Completed";
//     if (projectWip > 0) return "WIP";
//   }

//   return "NotStarted";
// };

const resolveUnitWorkStatusKey = (unit, project = null) => {
  const infrastructureType = unit.project?.infrastructureType ?? project?.infrastructureType;

  if (infrastructureType === "non-infra") {
    const nUnits = Number(unit.project?.nUnits ?? project?.nUnits ?? 0);
    const dropped = Number(unit.droppedUnit || 0);

    const completed =
      Number(unit.noOfUnitsCompleted || 0) +
      Number(unit.noOfUnitsCompletedNotFunctional || 0) +
      Number(unit.noOfUnitsFunctional || 0);
    const wip = Number(unit.noOfUnitsWorkInProgress || 0);

    // Only "Dropped" once every unit on this aggregate row has been dropped
    if (nUnits > 0 && dropped >= nUnits) return "Dropped";
    if (getProjectUnitCounterStatus(unit) === "Functional") return "Functional";
    if (completed > 0) return "Completed";
    if (wip > 0) return "WIP";

    const nigraniStatus = (unit.nigraniCurrentStatus || "").toLowerCase();
    if (nigraniStatus === "completed") return "Completed";
    if (nigraniStatus === "wip") return "WIP";

    return "NotStarted";
  }

  // Infra: one row = one physical unit, droppedUnit > 0 means THIS unit is dropped
  const completed =
    Number(unit.noOfUnitsCompleted || 0) +
    Number(unit.noOfUnitsCompletedNotFunctional || 0) +
    Number(unit.noOfUnitsFunctional || 0);
  const wip = Number(unit.noOfUnitsWorkInProgress || 0);

  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  if (getProjectUnitCounterStatus(unit) === "Functional") return "Functional";
  if (completed > 0) return "Completed";
  if (wip > 0) return "WIP";
  // A to-be-dropped unit has its own status: count it as Not Started, as the QPR drop
  // module does. Without this it fell through to the project-level fallback below and
  // was labelled "Completed" whenever the project had any completed units
  // (e.g. BRED20120087 showed 248 completed instead of 247).
  // (The unit-attachments grouping shows these in a separate ToBeDropped bucket —
  // see isToBeDroppedUnit / groupUnitsByWorkStatus.)
  if (Number(unit.noOfUnitsTobedropped || 0) > 0) return "NotStarted";
  // The unit's own Not Started count decides before Nigrani status or geotagging, the same
  // order as the dashboard units list (statusCounts.resolveUnitMapStatus). Without this a
  // geotagged unit with noOfUnitsNotStarted = 1 showed "Work In Progress" in the details
  // panel while the map listed it as Not Started.
  if (Number(unit.noOfUnitsNotStarted || 0) > 0) return "NotStarted";

  const nigraniStatus = (unit.nigraniCurrentStatus || "").trim().toLowerCase();
  if (nigraniStatus === "completed") return "Completed";
  if (nigraniStatus === "notstarted") return "NotStarted";
  if (
    nigraniStatus === "wip" ||
    Number(unit.isGeotagged || 0) > 0 ||
    (unit.lat != null && unit.lng != null)
  ) return "WIP";
  const hasBhuvanPhoto = (unit.attachments || []).some(
    (a) => a.attachmentType === "PHOTO1" || a.attachmentType === "PHOTO2"
  );
  if (hasBhuvanPhoto) return "WIP";

  if (project && completed === 0 && wip === 0) {
    const projectCompleted =
      Number(project.unitsCompleted || 0) +
      Number(project.unitsFunctional || 0) +
      Number(project.completedFunctionalUnits || 0) +
      Number(project.completedNotFunctionalUnits || 0);
    const projectWip = Number(project.workInProgressUnits || 0);
    if (projectCompleted > 0) return "Completed";
    if (projectWip > 0) return "WIP";
  }

  return "NotStarted";
};
const resolveUnitWorkStatus = (unit, project = null) =>
  formatUnitWorkStatusLabel(resolveUnitWorkStatusKey(unit, project));

const getNonInfraLiveStatusCounts = (project, units, latestProgress = null) => {
  if (latestProgress) {
    const cumulativeCompleted = Number(latestProgress.completed || 0);
    const functional = Number(latestProgress.functional || 0);
    return {
      Completed: Math.max(0, cumulativeCompleted - functional),
      Functional: functional,
      WIP: Math.max(
        0,
        Number(latestProgress.workStarted || 0) - cumulativeCompleted
      ),
      NotStarted: Number(latestProgress.notStarted || 0),
    };
  }

  const counts = {
    Completed: 0,
    Functional: 0,
    WIP: 0,
    NotStarted: 0,
  };

  for (const unit of units) {
    if (unit.isDeleted != null && Number(unit.isDeleted) !== 0) continue;

    const status = resolveUnitWorkStatusKey(unit, project);
    if (status === "Dropped") continue;
    if (status === "Completed") counts.Completed += 1;
    else if (status === "Functional") counts.Functional += 1;
    else if (status === "WIP") counts.WIP += 1;
    else counts.NotStarted += 1;
  }

  return counts;
};

const getNonInfraCountsOnlyBuckets = (counts) => ({
  NotStarted: { count: counts.NotStarted, Units: [] },
  WIP: { count: counts.WIP, Units: [] },
  Completed: { count: counts.Completed, Units: [] },
  Functional: { count: counts.Functional, Units: [] },
  ToBeDropped: { count: 0, Units: [] },
  Dropped: { count: 0, Units: [] },
});

// QPR-specific variant: isGeotagged and lat/lng are intentionally NOT treated as WIP.
// A unit that is geotagged but has no physical progress can still be dropped.
const resolveQprWorkStatusKey = (unit) => {
  // Non-infra: eligibility is based on remaining droppable capacity (WIP + NotStarted),
  // not on how many units are completed. A project with 6921 completed and 375 WIP
  // should still show as droppable — "Completed" would wrongly block the 375 WIP units.
  if (unit.project?.infrastructureType === "non-infra") {
    const nUnits = Number(unit.project?.nUnits ?? 0);
    const dropped = Number(unit.droppedUnit ?? 0);
    if (nUnits > 0 && dropped >= nUnits) return "Dropped";
    const wip = Number(unit.noOfUnitsWorkInProgress || 0);
    return wip > 0 ? "WIP" : "NotStarted";
  }

  const completed =
    Number(unit.noOfUnitsCompleted || 0) +
    Number(unit.noOfUnitsCompletedNotFunctional || 0) +
    Number(unit.noOfUnitsFunctional || 0);
  const wip = Number(unit.noOfUnitsWorkInProgress || 0);
  if (Number(unit.noOfUnitsFunctional || 0) > 0) return "Functional";
  if (completed > 0) return "Completed";
  if (wip > 0) return "WIP";
  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  const nigraniStatus = (unit.nigraniCurrentStatus || "").toLowerCase();
  if (nigraniStatus === "completed") return "Completed";
  if (nigraniStatus === "wip") return "WIP";
  return "NotStarted";
};

const resolveProjectWorkStatusKey = (project) => {
  const completed =
    Number(project?.unitsCompleted || 0) +
    Number(project?.unitsFunctional || 0) +
    Number(project?.completedFunctionalUnits || 0) +
    Number(project?.completedNotFunctionalUnits || 0);
  const wip = Number(project?.workInProgressUnits || 0);
  const notStarted = Number(project?.unitsNotStarted || 0);

  if (completed > 0) return "Completed";
  if (wip > 0) return "WIP";
  if (notStarted > 0) return "NotStarted";
  return null;
};

const resolveProjectWorkStatus = (project) => {
  const statusKey = resolveProjectWorkStatusKey(project);
  return statusKey ? formatUnitWorkStatusLabel(statusKey) : null;
};

const enrichUnitWorkStatus = (unit, project = null) => {
  unit.status = resolveUnitWorkStatus(unit, project);
  return unit;
};

const resolveOverallUnitStatus = (
  project,
  units = [],
  functionalUnitIds = null
) => {
  const activeUnits = units.filter(
    (unit) =>
      (unit.isDeleted == null || Number(unit.isDeleted) === 0) &&
      resolveUnitWorkStatusKey(unit, project) !== "Dropped"
  );
  const isFunctional = (unit) =>
    functionalUnitIds
      ? functionalUnitIds.has(unit.Id)
      : Number(unit.noOfUnitsFunctional || 0) > 0 ||
        String(unit.nigraniCurrentStatus || "").toLowerCase() === "functional";

  if (activeUnits.length > 0 && activeUnits.every(isFunctional)) {
    return formatUnitWorkStatusLabel("Functional");
  }

  const fromProject = resolveProjectWorkStatusKey(project);
  if (fromProject) return formatUnitWorkStatusLabel(fromProject);
  if (units.length === 1) return resolveUnitWorkStatus(units[0]);
  if (units.some((unit) => resolveUnitWorkStatusKey(unit) === "Completed")) {
    return formatUnitWorkStatusLabel("Completed");
  }
  if (units.some((unit) => resolveUnitWorkStatusKey(unit) === "WIP")) {
    return formatUnitWorkStatusLabel("WIP");
  }
  return units.length > 0 ? formatUnitWorkStatusLabel("NotStarted") : null;
};

const emptyGroupedUnitsByStatus = () => ({
  NotStarted: { Units: [] },
  WIP: { Units: [] },
  Completed: { Units: [] },
  Functional: { Units: [] },
  ToBeDropped: { Units: [] },
  Dropped: { Units: [] },
});

// True for an infra unit that resolveUnitWorkStatusKey labels "Not Started" only because
// it is marked to be dropped (drop requested, not yet approved, no completed/WIP progress).
const isToBeDroppedUnit = (unit, project = null) => {
  const infrastructureType = unit.project?.infrastructureType ?? project?.infrastructureType;
  if (infrastructureType === "non-infra") return false;
  return (
    Number(unit.noOfUnitsTobedropped || 0) > 0 &&
    resolveUnitWorkStatusKey(unit, project) === "NotStarted"
  );
};

// Only the unit-attachments Units section separates to-be-dropped units into their own
// bucket; everywhere else they keep the shared "Not Started" status.
const groupUnitsByWorkStatus = (
  units,
  project = null,
  functionalUnitIds = new Set()
) => {
  const grouped = emptyGroupedUnitsByStatus();

  for (const unit of units) {
    enrichUnitWorkStatus(unit, project);
    if (isToBeDroppedUnit(unit, project)) {
      unit.status = formatUnitWorkStatusLabel("ToBeDropped");
      grouped.ToBeDropped.Units.push(unit);
      continue;
    }
    const resolvedStatusKey = resolveUnitWorkStatusKey(unit, project);
    const statusKey =
      functionalUnitIds.has(unit.Id) && resolvedStatusKey !== "Dropped"
        ? "Functional"
        : resolvedStatusKey;
    unit.status = formatUnitWorkStatusLabel(statusKey);
    const bucket = grouped[statusKey] || grouped.NotStarted;
    bucket.Units.push(unit);
  }

  return grouped;
};

const PROJECT_ATTACHMENT_USER_INCLUDES = [
  ALLOWED_INCLUDES.projectMilestones,
  ALLOWED_INCLUDES.financialDetails,
  ALLOWED_INCLUDES.landDetails,
  ALLOWED_INCLUDES.contactDetails,
  ALLOWED_INCLUDES.tenderDetails,
  ALLOWED_INCLUDES.contractor,
  ALLOWED_INCLUDES.fundingPartners,
  ALLOWED_INCLUDES.sector,
  ALLOWED_INCLUDES.projectType,
  ALLOWED_INCLUDES.district,
  ALLOWED_INCLUDES.state,
  ALLOWED_INCLUDES.block,
  { model: db.financialYears, as: "approvalFinancialYear", required: false },
  { model: db.projectBatches, as: "batch", required: false },
  { model: db.sharingRatios, as: "sharingRatio", required: false },
  { model: db.projectSchemes, as: "projectScheme", required: false },
  { model: db.pqProjectTypes, as: "pqProjectType", required: false },
  { model: db.projectSubTypes, as: "projectSubType", required: false },
];

const normalizeAttachmentSearchTerm = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const normalized = String(value)
    .replace(/,/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  return normalized || null;
};

const resolveProjectIdsForAttachmentUsersSearch = async ({
  search,
  projectUniqueId,
  projectName,
  stateId,
}) => {
  const trimmedSearch =
    normalizeAttachmentSearchTerm(search) ||
    normalizeAttachmentSearchTerm(projectUniqueId) ||
    normalizeAttachmentSearchTerm(projectName);
  const trimmedStateId = stateId?.trim();

  if (!trimmedSearch && !trimmedStateId) {
    return null;
  }

  const stateFilter = trimmedStateId ? { stateId: trimmedStateId } : {};

  if (trimmedSearch) {
    const exactMatch = await projects.findOne({
      where: {
        projectUniqueId: { [Op.iLike]: trimmedSearch },
        ...stateFilter,
      },
      attributes: ["Id"],
    });
    if (exactMatch) {
      return { projectIds: [exactMatch.Id] };
    }

    const searchPattern = `%${trimmedSearch}%`;
    const searchWhere =
      trimmedSearch.length < 4
        ? {
            ...stateFilter,
            projectName: { [Op.iLike]: searchPattern },
          }
        : {
            ...stateFilter,
            [Op.or]: [
              { projectName: { [Op.iLike]: searchPattern } },
              { projectUniqueId: { [Op.iLike]: searchPattern } },
              {
                "$unitDetails.titleOrProjectName$": {
                  [Op.iLike]: searchPattern,
                },
              },
            ],
          };

    const projectRows = await projects.findAll({
      where: searchWhere,
      attributes: ["Id"],
      include:
        trimmedSearch.length < 4
          ? []
          : [
              {
                model: db.projectUnitDetails,
                as: "unitDetails",
                attributes: [],
                required: false,
                where: { [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }] },
              },
            ],
      order: [["createdAt", "DESC"]],
      limit: 1,
      distinct: true,
      subQuery: false,
    });

    return { projectIds: projectRows.map((row) => row.Id) };
  }

  const projectRows = await projects.findAll({
    where: stateFilter,
    attributes: ["Id"],
    order: [["createdAt", "DESC"]],
    limit: 1,
  });

  return { projectIds: projectRows.map((row) => row.Id) };
};

const parseIncludeAllUnits = (value) => {
  if (value === undefined || value === null || value === "") return false;
  const normalized = String(value).toLowerCase().trim();
  return normalized === "true" || normalized === "1" || normalized === "yes";
};

const getAttachmentUsersUnitSelection = async (
  projectId,
  { unitCode, includeAllUnits = false } = {}
) => {
  // Fetch project info FIRST — needed for the drop-filter below
  const projectRow = await projects.findByPk(projectId, {
    attributes: ["projectUniqueId", "infrastructureType", "nUnits"],
    raw: true,
  });

  const unitWhere = {
    projectId,
    [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
  };

  const trimmedUnitCode = unitCode?.trim();
  if (trimmedUnitCode) {
    unitWhere.unitCode = trimmedUnitCode;
  }

  let allUnits = await db.projectUnitDetails.findAll({
    where: unitWhere,
    attributes: ["Id", "unitCode", "unitId", "createdAt", "droppedUnit"],
    order: [
      ["createdAt", "ASC"],
      ["unitCode", "ASC"],
    ],
    raw: true,
  });

  const isNonInfra = projectRow?.infrastructureType === "non-infra";
  const nUnits = Number(projectRow?.nUnits) || 0;

  allUnits = allUnits.filter((unit) => {
    const dropped = Number(unit.droppedUnit) || 0;
    if (dropped === 0) return true;
    if (isNonInfra) return dropped < nUnits;
    return false;
  });

  if (includeAllUnits || allUnits.length === 0) {
    return { unitIds: allUnits.map((unit) => unit.Id) };
  }

  const unitIds = allUnits.map((unit) => unit.Id);
  const { entityIdToUnitId, entityIds } = buildUnitEntityIdLookup(allUnits);

  const [unitsWithAttachmentsFromLookup, userProjectRows, officerRows] =
    await Promise.all([
      collectUnitIdsFromNigraniAttachments(
        allUnits,
        projectRow?.projectUniqueId,
        entityIdToUnitId,
        entityIds
      ),
      db.userProjects.findAll({
        where: {
          [Op.or]: [
            { projectId: { [Op.in]: unitIds } },
            { projectId },
          ],
          ...ACTIVE_USER_PROJECT_WHERE,
        },
        attributes: ["projectId"],
        include: [
          {
            model: db.users,
            attributes: [],
            include: [{ model: db.roles, as: "role", attributes: ["name"] }],
          },
        ],
      }),
      db.projectUnitOfficers.findAll({
        where: { projectUnitId: { [Op.in]: unitIds }, isActive: true },
        attributes: ["projectUnitId"],
        raw: true,
      }),
    ]);

  const hasProjectLevelNigraniOfficer = userProjectRows.some((row) => {
    const plain = row.get ? row.get({ plain: true }) : row;
    return (
      plain.projectId === projectId &&
      resolveOfficerRoleName(plain.user?.role?.name)
    );
  });

  const unitsWithUsers = new Set(
    userProjectRows
      .filter((row) => {
        const plain = row.get ? row.get({ plain: true }) : row;
        return (
          unitIds.includes(plain.projectId) &&
          resolveOfficerRoleName(plain.user?.role?.name)
        );
      })
      .map((row) => row.projectId)
  );
  const unitsWithOfficers = new Set(
    officerRows.map((row) => row.projectUnitId)
  );

  const selectedUnitIds = allUnits
    .filter(
      (unit) =>
        unitsWithAttachmentsFromLookup.has(unit.Id) ||
        unitsWithUsers.has(unit.Id) ||
        unitsWithOfficers.has(unit.Id) ||
        hasProjectLevelNigraniOfficer
    )
    .map((unit) => unit.Id);

  return { unitIds: selectedUnitIds };
};

const buildProjectUnitAttachmentUsersPayload = async (projectId, options = {}) => {
  const projectRecord = await projects.findByPk(projectId, {
    include: PROJECT_ATTACHMENT_USER_INCLUDES,
  });

  if (!projectRecord) return null;

  const plainProject = projectRecord.get({ plain: true });
  const ucShareSummary = await getUcShareSummariesByProjectId([projectId]);
  const effectiveUnits = ucShareSummary.get(projectId)?.effectiveUnits ?? 0;

  // Computed before any infra display overwrite so numerators stay the stored
  // projectFinancialDetails values.
  let derivedShareValues = buildDerivedShareValuesFromFinancials(
    plainProject.financialDetails,
    effectiveUnits
  );

  // Non-infra: deduct drops approved since migration from the stored totals (see
  // applyNonInfraNewDrops). Per-unit shares follow, so they stay cost / active units.
  if (plainProject.infrastructureType === "non-infra" && plainProject.financialDetails) {
    const nonInfraUnits = await db.projectUnitDetails.findAll({
      where: { projectId, [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }] },
      attributes: ["unitCost", "droppedUnit"],
      raw: true,
    });
    const adjusted = applyNonInfraNewDrops(plainProject.financialDetails, {
      unitCost: nonInfraUnits.find((u) => u.unitCost != null && u.unitCost !== "")?.unitCost,
      droppedTotal: nonInfraUnits.reduce((s, u) => s + (Number(u.droppedUnit) || 0), 0),
      legacyDropped: plainProject.unitDropped,
    });
    if (adjusted !== plainProject.financialDetails) {
      Object.assign(plainProject.financialDetails, adjusted);
      derivedShareValues = buildDerivedShareValuesFromFinancials(plainProject.financialDetails, effectiveUnits);
    }
  }

  // Infra: replace the stale project-level financialDetails totals with the
  // sum of actual per-unit cost/share fields across the currently non-dropped
  // units, so the "Overall Cost Details" card matches the live unit data
  // instead of the original (pre-drop) stored total. Only do this when a
  // unit was actually dropped — otherwise financialDetails is already
  // correct, and per-unit centralShare/stateShare (legacy-imported data)
  // can be stale/wrong even though nothing was dropped.
  const isInfraLike = plainProject.infrastructureType === "infra" || plainProject.infrastructureType === "central";
  if (isInfraLike && plainProject.financialDetails) {
    const allUnitRows = await db.projectUnitDetails.findAll({
      where: {
        projectId,
        [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
      },
      attributes: ["centralShare", "stateShare", "unitCost", "droppedUnit"],
      raw: true,
    });

    const hasDroppedUnit = allUnitRows.some((u) => u.droppedUnit === 1);

    if (hasDroppedUnit) {
      let totalCost = D(0);
      let totalCentral = D(0);
      let totalState = D(0);
      for (const u of allUnitRows) {
        if (u.droppedUnit === 1) continue;
        const centralShare = D(u.centralShare);
        const stateShare = D(u.stateShare);
        const unitCost = u.unitCost != null && u.unitCost !== ""
          ? D(u.unitCost)
          : add(centralShare, stateShare);
        totalCost = add(totalCost, unitCost);
        totalCentral = add(totalCentral, centralShare);
        totalState = add(totalState, stateShare);
      }

      // No rounding — exact decimal sums (same as stored unit shares).
      plainProject.financialDetails.totalProjectCost = toNumber(totalCost);
      plainProject.financialDetails.centralSupport = toNumber(totalCentral);
      plainProject.financialDetails.stateSupport = toNumber(totalState);
    }
  }

  const includeAllUnits = parseIncludeAllUnits(options.includeAllUnits);
  const { unitIds: selectedUnitIds } = await getAttachmentUsersUnitSelection(
    projectId,
    {
      unitCode: options.unitCode,
      includeAllUnits,
    }
  );

  if (selectedUnitIds.length === 0) {
    await applyProjectDisplayFallbacks(plainProject);
    const sharingRatio = await resolveProjectSharingRatio(plainProject);
    const { unitDetails: _unitDetails, matchedUnit: _matchedUnit, sharingRatio: _sharingRatioRecord, ...project } =
      plainProject;
    return {
      project: {
        ...project,
        sharingRatio,
        effectiveUnits,
        status: resolveProjectWorkStatus(project),
      },
      ...emptyGroupedUnitsByStatus(),
    };
  }

  const unitRecords = await db.projectUnitDetails.findAll({
    where: {
      Id: selectedUnitIds,
      projectId,
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    include: [
      { model: db.blocks, as: "block", required: false },
      { model: db.districts, as: "district", required: false },
      { model: db.states, as: "state", required: false },
      { model: db.areaTypes, as: "areaType", required: false },
      {
        model: db.sharingRatios,
        as: "sharingRatioDetails",
        attributes: ["central_share", "state_share"],
        required: false,
      },
    ],
  });
  const unitRecordById = new Map(unitRecords.map((unit) => [unit.Id, unit]));
  const orderedUnitRecords = selectedUnitIds
    .map((unitId) => unitRecordById.get(unitId))
    .filter(Boolean);

  const unitIds = orderedUnitRecords.map((unit) => unit.Id);
  const { entityIdToUnitId, entityIds } =
    buildUnitEntityIdLookup(orderedUnitRecords);

  const attachmentsByUnitId = await fetchUnitImageAttachmentsForProject({
    units: orderedUnitRecords,
    projectUniqueId: plainProject.projectUniqueId,
    entityIdToUnitId,
    entityIds,
  });

  const attachmentCreatorIds = new Set();
  for (const attachmentList of attachmentsByUnitId.values()) {
    for (const attachment of attachmentList) {
      if (attachment?.createdBy) attachmentCreatorIds.add(attachment.createdBy);
    }
  }

  const attachmentCreatorUsers = attachmentCreatorIds.size
    ? await db.users.findAll({
        where: { Id: [...attachmentCreatorIds] },
        attributes: [
          "Id",
          "firstName",
          "lastName",
          "name",
          "username",
          "email",
          "phoneNumber",
          "designation",
        ],
        include: [{ model: db.roles, as: "role", attributes: ["name", "label"] }],
      })
    : [];

  const attachmentCreatorUserMap = new Map(
    attachmentCreatorUsers.map((user) => {
      const plain = user.get ? user.get({ plain: true }) : user;
      return [plain.Id, plain];
    })
  );

  const userProjectRows = unitIds.length
    ? await db.userProjects.findAll({
        where: {
          [Op.or]: [
            { projectId: { [Op.in]: unitIds } },
            { projectId },
          ],
          ...ACTIVE_USER_PROJECT_WHERE,
        },
        attributes: [
          "Id",
          "userId",
          "projectId",
          "status",
          "remarks",
          "createdAt",
          "updatedAt",
        ],
        include: USER_PROJECT_OFFICER_INCLUDE,
      })
    : [];

  const { projectLevelAssignments, unitLevelByUnitId } =
    splitUserProjectsByScope(userProjectRows, projectId, unitIds);

  const officerRows = unitIds.length
    ? await db.projectUnitOfficers.findAll({
        where: {
          projectUnitId: unitIds,
          isActive: true,
        },
        include: [
          {
            model: db.users,
            as: "officer",
            attributes: [
              "Id",
              "firstName",
              "lastName",
              "name",
              "username",
              "email",
              "phoneNumber",
              "designation",
            ],
          },
        ],
      })
    : [];

  const officersByUnitId = new Map();
  for (const row of officerRows) {
    const plain = row.get ? row.get({ plain: true }) : row;
    const list = officersByUnitId.get(plain.projectUnitId) || [];
    list.push(plain);
    officersByUnitId.set(plain.projectUnitId, list);
  }

  const allUserIds = new Set();
  const units = [];

  for (const unitRecord of orderedUnitRecords) {
    const plainUnit = unitRecord.get({ plain: true });
    const attachments = attachmentsByUnitId.get(plainUnit.Id) || [];
    const unitLevelAssignments = unitLevelByUnitId.get(plainUnit.Id) || [];
    const unitProjectOfficers = officersByUnitId.get(plainUnit.Id) || [];
    const attachmentUploaders = buildAttachmentUploaderOfficers(
      attachments,
      attachmentCreatorUserMap
    );
    let { officerHierarchy, officers: hierarchicalOfficers } =
      buildOfficerHierarchyForUnit({
        projectLevelAssignments,
        unitLevelAssignments,
        projectUnitOfficers: unitProjectOfficers,
        attachmentUploaders,
      });

    attachments.forEach((attachment) => {
      if (attachment?.createdBy) allUserIds.add(attachment.createdBy);
    });

    unitLevelAssignments.forEach((assignment) => {
      const plain = assignment.get ? assignment.get({ plain: true }) : assignment;
      if (plain.userId) allUserIds.add(plain.userId);
    });
    projectLevelAssignments.forEach((assignment) => {
      const plain = assignment.get ? assignment.get({ plain: true }) : assignment;
      if (plain.userId) allUserIds.add(plain.userId);
    });
    hierarchicalOfficers.forEach((officer) => {
      if (officer.userId) allUserIds.add(officer.userId);
    });

    units.push({
      ...plainUnit,
      derivedShareValues,
      attachments,
      assignedUsers: buildAssignedUsersFromOfficers(
        hierarchicalOfficers,
        plainUnit.Id
      ),
      officerHierarchy,
      officers: hierarchicalOfficers,
    });
  }

  const functionalUnitIds = new Set(
    units
      .filter(
        (unit) =>
          Number(unit.noOfUnitsFunctional || 0) > 0 ||
          String(unit.nigraniCurrentStatus || "").toLowerCase() === "functional"
      )
      .map((unit) => unit.Id)
  );

  for (const unit of units) {
    applyUnitDisplayFallbacks(unit, plainProject);
    enrichUnitWorkStatus(unit, plainProject);
  }

  const users = allUserIds.size
    ? await db.users.findAll({
        where: { Id: [...allUserIds] },
        attributes: [
          "Id",
          "firstName",
          "lastName",
          "name",
          "username",
          "email",
          "phoneNumber",
          "designation",
        ],
      })
    : [];

  const userMap = new Map();
  for (const user of users) {
    const plainUser = user.get ? user.get({ plain: true }) : user;
    userMap.set(
      plainUser.Id,
      await decryptOfficerUserForResponse(plainUser)
    );
  }

  for (const unit of units) {
    unit.attachments = unit.attachments.map((attachment) => ({
      Id: attachment.Id,
      entityId: attachment.entityId,
      entityType: attachment.entityType,
      attachmentType: attachment.attachmentType,
      name: attachment.name ?? null,
      path: attachment.path,
      progress: attachment.progress ?? null,
      remarks: attachment.remarks ?? null,
      status: attachment.status ?? null,
      createdBy: attachment.createdBy ?? null,
      updatedBy: attachment.updatedBy ?? null,
      createdAt: attachment.createdAt,
      updatedAt: attachment.updatedAt,
      uploadedBy: attachment.createdBy
        ? userMap.get(attachment.createdBy) || null
        : null,
    }));
    unit.assignedUsers = await Promise.all(
      unit.assignedUsers.map(async (assignment) => ({
        ...assignment,
        user: assignment.user
          ? await decryptOfficerUserForResponse(assignment.user)
          : userMap.get(assignment.userId) || null,
      }))
    );

    const decryptOfficerEntries = async (entries) =>
      Promise.all(
        entries.map(async (entry) => ({
          ...entry,
          user: entry.user
            ? await decryptOfficerUserForResponse(entry.user)
            : userMap.get(entry.userId) || null,
        }))
      );

    unit.officers = await decryptOfficerEntries(unit.officers);
    unit.officerHierarchy = {
      stateOfficers: await decryptOfficerEntries(
        unit.officerHierarchy.stateOfficers
      ),
      districtOfficers: await decryptOfficerEntries(
        unit.officerHierarchy.districtOfficers
      ),
      fieldOfficers: await decryptOfficerEntries(
        unit.officerHierarchy.fieldOfficers
      ),
    };
  }

  const unitDetails = units.map(
    ({
      attachments,
      assignedUsers,
      officers,
      officerHierarchy,
      ...unit
    }) => unit
  );
  plainProject.unitDetails = unitDetails;
  await applyProjectDisplayFallbacks(plainProject);

  const sharingRatio = await resolveProjectSharingRatio(plainProject);
  for (const unit of units) {
    unit.sharingRatio = await resolveUnitSharingRatio(unit);
    delete unit.sharingRatioDetails;
  }

  const {
    unitDetails: _unitDetails,
    matchedUnit: _matchedUnit,
    sharingRatio: _sharingRatioRecord,
    ...project
  } = plainProject;

  const overallUnitStatus = resolveOverallUnitStatus(
    project,
    units,
    functionalUnitIds
  );
  if (!project.status || overallUnitStatus === "Functional") {
    project.status = overallUnitStatus;
  }

  const grouped = groupUnitsByWorkStatus(units, project, functionalUnitIds);

  let nonInfraLiveStatusCounts = null;
  if (String(project.infrastructureType || "").toLowerCase() === "non-infra") {
    const latestProgress = await db.qprNonInfraProgressHistory.findOne({
      where: { projectId },
      attributes: ["notStarted", "workStarted", "completed", "functional"],
      order: [["updatedAt", "DESC"], ["Id", "DESC"]],
      raw: true,
    });
    let statusUnits = [];
    if (!latestProgress) {
      statusUnits = await db.projectUnitDetails.findAll({
        where: {
          projectId,
          [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
        },
        attributes: [
          "Id",
          "isDeleted",
          "droppedUnit",
          "noOfUnitsCompleted",
          "noOfUnitsCompletedNotFunctional",
          "noOfUnitsFunctional",
          "noOfUnitsWorkInProgress",
          "noOfUnitsNotStarted",
          "nigraniCurrentStatus",
        ],
        raw: true,
      });
    }
    nonInfraLiveStatusCounts = getNonInfraLiveStatusCounts(
      project,
      statusUnits,
      latestProgress
    );
  }

  // With every unit loaded, an infra project's live counts are the bucket sizes (one row =
  // one unit). The stored project columns can be stale (e.g. BRED20120087 stores
  // unitsCompleted = 1 against 247 completed units), and the project page computes its
  // completion % from them, so return counts that agree with the unit lists.
  const liveCounts =
    nonInfraLiveStatusCounts
      ? {
          unitsCompleted: nonInfraLiveStatusCounts.Completed,
          unitsFunctional: nonInfraLiveStatusCounts.Functional,
          workInProgressUnits: nonInfraLiveStatusCounts.WIP,
          unitsNotStarted: nonInfraLiveStatusCounts.NotStarted,
        }
      : isInfraLike && parseIncludeAllUnits(options.includeAllUnits)
      ? {
          unitsCompleted:
            grouped.Completed.Units.length + grouped.Functional.Units.length,
          unitsFunctional: grouped.Functional.Units.length,
          workInProgressUnits: grouped.WIP.Units.length,
          // To-be-dropped units still count as Not Started here, as before; their own
          // count is returned separately for the ToBeDropped bucket.
          unitsNotStarted:
            grouped.NotStarted.Units.length + grouped.ToBeDropped.Units.length,
          unitsToBeDropped: grouped.ToBeDropped.Units.length,
        }
      : {};

  const statusGroups = nonInfraLiveStatusCounts
    ? getNonInfraCountsOnlyBuckets(nonInfraLiveStatusCounts)
    : grouped;

  return {
    project: {
      ...project,
      ...liveCounts,
      ...(nonInfraLiveStatusCounts
        ? {
            unitStatusCounts: {
              Completed: nonInfraLiveStatusCounts.Completed,
              Functional: nonInfraLiveStatusCounts.Functional,
              WIP: nonInfraLiveStatusCounts.WIP,
              "Not Started": nonInfraLiveStatusCounts.NotStarted,
            },
          }
        : {}),
      sharingRatio,
      effectiveUnits,
    },
    ...statusGroups,
  };
};

const searchProjectUnitAttachmentUsers = async ({
  Id,
  search,
  projectUniqueId,
  projectName,
  stateId,
  unitCode,
  includeAllUnits,
} = {}) => {
  const trimmedId = typeof Id === "string" ? Id.trim() : Id;
  if (trimmedId) {
    return buildProjectUnitAttachmentUsersPayload(trimmedId, {
      unitCode,
      includeAllUnits,
    });
  }

  const resolved = await resolveProjectIdsForAttachmentUsersSearch({
    search,
    projectUniqueId,
    projectName,
    stateId,
  });

  if (resolved === null) {
    return { error: "MISSING_SEARCH_PARAMS" };
  }

  const projectIds = resolved.projectIds || [];

  if (projectIds.length === 0) return null;

  return buildProjectUnitAttachmentUsersPayload(projectIds[0], {
    unitCode,
    includeAllUnits,
  });
};

const getProjectUnitAttachmentUsersByUniqueId = async (projectUniqueId) =>
  searchProjectUnitAttachmentUsers({ projectUniqueId });

/**
 * Returns the unit object as it appears in /unit-attachments <Status>.Units[i].
 * Reuses buildProjectUnitAttachmentUsersPayload; does not modify shared helpers.
 */
const getUnitDetailsById = async (unitId) => {
  if (!unitId) return null;

  const unitRecord = await db.projectUnitDetails.findOne({
    where: {
      Id: unitId,
      [Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    attributes: ["Id", "projectId", "unitCode", "nigraniCurrentStatus"],
    raw: true,
  });

  if (!unitRecord?.projectId) return null;

  const result = await buildProjectUnitAttachmentUsersPayload(unitRecord.projectId, {
    unitCode: unitRecord.unitCode || undefined,
    includeAllUnits: true,
  });

  if (!result) return null;

  for (const key of [
    "NotStarted",
    "WIP",
    "Completed",
    "Functional",
    "ToBeDropped",
    "Dropped",
  ]) {
    const unit = result[key]?.Units?.find((u) => u.Id === unitRecord.Id);
    if (unit) {
      // The ToBeDropped bucket exists only for the unit-attachments Units section;
      // this API keeps the shared status, so such a unit stays "Not Started" as before.
      if (key === "ToBeDropped") {
        unit.status = formatUnitWorkStatusLabel("NotStarted");
      }
      unit.nigraniCurrentStatus = unitRecord.nigraniCurrentStatus ?? null;
      return unit;
    }
  }

  return null;
};

const getDefaultSharingRatioForState = (stateName) => {
  if (!stateName) return { central: 60, state: 40 };
  const name = stateName.toUpperCase();
  const specialStates = [
    "TRIPURA", "ASSAM", "ARUNACHAL PRADESH", "MANIPUR", 
    "MEGHALAYA", "MIZORAM", "NAGALAND", "SIKKIM", 
    "HIMACHAL PRADESH", "UTTARAKHAND", "JAMMU & KASHMIR", "JAMMU AND KASHMIR"
  ];
  if (specialStates.includes(name)) {
    return { central: 90, state: 10 };
  }
  const ut100 = [
    "LADAKH", "LAKSHADWEEP", "ANDAMAN & NICOBAR", "ANDAMAN AND NICOBAR ISLANDS",
    "DADRA & NAGAR HAVELI AND DAMAN & DIU", "DADRA AND NAGAR HAVELI AND DAMAN AND DIU",
    "CHANDIGANDH", "CHANDIGARH"
  ];
  if (ut100.includes(name)) {
    return { central: 100, state: 0 };
  }
  return { central: 60, state: 40 };
};

// const getQprUnits = async (query, actorId) => {
//   console.log("hi")
//   const { search = "", unitIds, page, limit, projectId } = query;
//   const isBrowseMode = !unitIds;
//   const isProjectFilter = !!projectId;

//   let baseWhere = {
//     [db.Sequelize.Op.and]: [
//       { [db.Sequelize.Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] }
//     ]
//   };

//   if (actorId) {
//     const actor = await db.users.findByPk(actorId, {
//       attributes: ["stateId", "districtId", "cgoId"],
//       include: [{ model: db.roles, as: "role", attributes: ["name"] }],
//     });

//     if (actor?.role?.name) {
//       if (ROLE_BASED_LISTING_STATE_ROLES.includes(actor.role.name) && actor.stateId) {
//         baseWhere.stateId = actor.stateId;
//       } else if (ROLE_BASED_LISTING_DISTRICT_ROLES.includes(actor.role.name) && actor.districtId) {
//         baseWhere.districtId = actor.districtId;
//       }
//       else if (ROLE_BASED_LISTING_CGO_ROLES.includes(actor.role.name) && actor.cgoId) {
//         baseWhere[db.Sequelize.Op.and].push({
//           "$project.cgoId$": actor.cgoId,
//         });
//       }
//     }
//   }

//   if (unitIds) {
//     baseWhere[db.Sequelize.Op.and].push({
//       Id: { [db.Sequelize.Op.in]: unitIds.split(",") }
//     });
//   }

//   if (projectId) {
//     // Accept both numeric FK (projectId) and string project code (projectUniqueId)
//     if (isNaN(projectId)) {
//       baseWhere[db.Sequelize.Op.and].push({
//         "$project.projectUniqueId$": projectId
//       });
//     } else {
//       baseWhere[db.Sequelize.Op.and].push({ projectId });
//     }
//   }

//   // The plain "list eligible candidates" browse (no search text) is the only
//   // mode where eligibility is fully determined by these columns — searching
//   // still needs ineligible matches back (to show why they're excluded), so it
//   // must see every LEGACY_NULL-excluded row, not just the eligible ones.
//   const isPaginatedEligibleListing = isBrowseMode && !search && !isProjectFilter;

//   if (isBrowseMode) {
//     // Legacy-migrated projects that never received a real project code are stored
//     // with a "LEGACY_NULL_<id>" placeholder projectUniqueId (unitCode/unitId are
//     // also blank). These aren't real, actionable units — exclude them from the
//     // drop-candidate list. Drop validation / status-merge lookups (unitIds mode)
//     // are untouched since a unit already tracked in qprUnitDrops must still resolve.
//     baseWhere[db.Sequelize.Op.and].push({
//       "$project.projectUniqueId$": { [db.Sequelize.Op.notILike]: "LEGACY_NULL%" }
//     });
//   }

//   if (isPaginatedEligibleListing) {
//     // Push the columns that resolveUnitWorkStatusKey() treats as an immediate
//     // "Completed"/"WIP" short-circuit (and the isGeotagged/UC-ratio checks the
//     // eligibility filter below applies directly) down into SQL. These are
//     // strictly necessary conditions for a unit to end up "NotStarted" and
//     // eligible, so this can only shrink the candidate set, never drop a unit
//     // that would have been eligible — it just avoids loading/joining/computing
//     // every Completed or WIP unit in the table (the vast majority of rows)
//     // before filtering in JS. Only applied here (not for search, which needs
//     // ineligible matches too) and not for unitIds mode (validation needs those
//     // units as-is regardless of current status).
//     // Eligible = NotStarted (geotagged or not). WIP and Completed are blocked.
//     baseWhere[db.Sequelize.Op.and].push(
//       // Allow infra units with droppedUnit=0, AND non-infra units that still have remaining droppable units
//       db.sequelize.literal(`(
//         "projectUnitDetails"."droppedUnit" IS NULL
//         OR "projectUnitDetails"."droppedUnit" = 0
//         OR (
//           "project"."infrastructureType" = 'non-infra'
//           AND COALESCE("projectUnitDetails"."droppedUnit", 0) < COALESCE("project"."nUnits", 0)
//         )
//       )`),
//       { [db.Sequelize.Op.or]: [{ noOfUnitsCompleted: null }, { noOfUnitsCompleted: 0 }] },
//       { [db.Sequelize.Op.or]: [{ noOfUnitsCompletedNotFunctional: null }, { noOfUnitsCompletedNotFunctional: 0 }] },
//       { [db.Sequelize.Op.or]: [{ noOfUnitsFunctional: null }, { noOfUnitsFunctional: 0 }] },
//       { [db.Sequelize.Op.or]: [{ noOfUnitsWorkInProgress: null }, { noOfUnitsWorkInProgress: 0 }] },
//       { [db.Sequelize.Op.or]: [
//           { nigraniCurrentStatus: null },
//           db.sequelize.where(
//             db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.nigraniCurrentStatus")),
//             { [db.Sequelize.Op.notIn]: ["completed", "wip"] }
//           )
//         ] }
//     );
//     // NOTE: project-level completedFunctionalUnits / completedNotFunctionalUnits filters removed —
//     // they incorrectly excluded ALL units of a project that had any aggregate completions reported,
//     // even when individual units were genuinely NotStarted. Unit-level columns above are sufficient.
//     // NOTE: isGeotagged and lat/lng filters removed — geotagged NotStarted units are eligible.
//   }

//   const includeBlock = [
//     {
//       model: db.projects,
//       as: "project",
//       required: true,
//       attributes: ["projectUniqueId", "projectName", "cgoId", "infrastructureType", "nUnits"],
//       include: [
//         {
//           model: db.refStatuses,
//           as: "refStatus",
//           required: true,
//           attributes: [],
//           where: { name: { [db.Sequelize.Op.in]: ["APPROVED", "APPROVED BY SLC"] } }
//         },
//         {
//           model: db.sectors,
//           as: "sector",
//           attributes: ["name"]
//         },
//         {
//           model: db.cgos,
//           as: "cgo",
//           attributes: ["Id", "name"],
//           required: false,
//         },
//         {
//           model: db.projectFinancialDetails,
//           as: "financialDetails",
//           attributes: ["centralSupport", "stateSupport", "totalProjectCost", "totalCentralUcReceived", "central_share_bill"]
//         },
//         {
//           model: db.sharingRatios,
//           as: "sharingRatio",
//           attributes: ["central_share", "state_share"]
//         },
//         {
//           model: db.financialYears,
//           as: "approvalFinancialYear",
//           attributes: ["value"],
//           required: false
//         },
//         {
//           model: db.pqProjectTypes,
//           as: "pqProjectType",
//           attributes: ["name"],
//           required: false,
//         }
//       ]
//     },
//     {
//       model: db.districts,
//       as: "district",
//       attributes: ["name", "districtName"]
//     },
//     {
//       model: db.blocks,
//       as: "block",
//       attributes: ["name"],
//       include: [{
//         model: db.districts,
//         as: "district",
//         attributes: ["name", "districtName"],
//         required: false
//       }]
//     },
//     {
//       model: db.states,
//       as: "state",
//       attributes: ["name"]
//     }
//   ];

//   if (search) {
//     const searchLower = search.toLowerCase();
//     baseWhere[db.Sequelize.Op.or] = [
//       db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.unitId")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
//       db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.unitCode")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
//       db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.titleOrProjectName")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
//       db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("project.projectUniqueId")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
//       db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.Id")), { [db.Sequelize.Op.like]: `%${searchLower}%` })
//     ];
//   }

//   const parsedPage = parseInt(page) || 1;
//   const parsedLimit = parseInt(limit) || (isProjectFilter ? 500 : 100);
//   const offset = (parsedPage - 1) * parsedLimit;

//   // The no-search "pending drop candidates" listing has its eligibility fully
//   // expressed in baseWhere above, so SQL can paginate it directly. Search and
//   // unitIds mode must NOT be limited here — search needs every matching unit
//   // (eligible or not) back, and unitIds callers (drop validation / merging
//   // drop status) rely on getting every requested unit back regardless of page.
//   const units = await db.projectUnitDetails.findAll({
//     where: baseWhere,
//     include: includeBlock,
//     ...(isPaginatedEligibleListing || isProjectFilter ? { limit: parsedLimit, offset } : {}),
//     order: [["createdAt", "DESC"]]
//   });

//   const mapped = units.map(u => {
//     let unitCostValue = D(0);
//     if (u.unitCost) {
//       unitCostValue = D(u.unitCost);
//     }

//     const isLakhs = lt(unitCostValue, 10000);
//     if (isLakhs) {
//       unitCostValue = lakhsToRupees(unitCostValue);
//     }

//     const fin = u.project?.financialDetails;
//     const centralSupport = D(fin?.centralSupport);
//     const stateSupport = D(fin?.stateSupport);
//     const totalProjectCost = D(fin?.totalProjectCost);
//     const centralUcReceived = D(fin?.totalCentralUcReceived);
//     // central_share_bill is the exact central-only portion of the billed
//     // amount already tracked on the project — not an approximation via the
//     // centralSupport/totalProjectCost ratio applied to the gross total.
//     const sparshCentralLakh = rupeesToLakhs(fin?.central_share_bill);
//     const totalUcLakh = add(centralUcReceived, sparshCentralLakh);

//     let centralShare = D(0);
//     let stateShare = D(0);

//     if (gt(totalProjectCost, 0) && (gt(centralSupport, 0) || gt(stateSupport, 0))) {
//       centralShare = mul(unitCostValue, div(centralSupport, totalProjectCost));
//       stateShare = mul(unitCostValue, div(stateSupport, totalProjectCost));
//     } else {
//       const sr = u.project?.sharingRatio;
//       if (sr && sr.central_share !== null && sr.state_share !== null) {
//         const totalShareRatio = add(sr.central_share, sr.state_share);
//         if (gt(totalShareRatio, 0)) {
//           centralShare = mul(unitCostValue, div(sr.central_share, totalShareRatio));
//           stateShare = mul(unitCostValue, div(sr.state_share, totalShareRatio));
//         }
//       } else {
//         const stateName = u.state?.name || "";
//         const defaultRatio = getDefaultSharingRatioForState(stateName);
//         const totalShareRatio = add(defaultRatio.central, defaultRatio.state);
//         centralShare = mul(unitCostValue, div(defaultRatio.central, totalShareRatio));
//         stateShare = mul(unitCostValue, div(defaultRatio.state, totalShareRatio));
//       }
//     }

//     const formatRupeesVal = (val) => {
//       return "₹" + toNumber(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
//     };

//     const unitCostNumber = toNumber(unitCostValue);
//     const centralShareNumber = toNumber(centralShare);
//     const stateShareNumber = toNumber(stateShare);
//     const costFormatted = formatRupeesVal(unitCostNumber);
//     const centralShareFormatted = formatRupeesVal(centralShareNumber);
//     const stateShareFormatted = formatRupeesVal(stateShareNumber);

//     let totalProjectCostValue = toNumber(lakhsToRupees(totalProjectCost));
//     let centralSupportValue = toNumber(lakhsToRupees(centralSupport));
//     let stateSupportValue = toNumber(lakhsToRupees(stateSupport));

//     const _nUnits = u.project?.nUnits != null ? Number(u.project.nUnits) : 0;
//     const _droppedUnit = u.droppedUnit != null ? Number(u.droppedUnit) : 0;
//     if (u.project?.infrastructureType === "non-infra" && _nUnits > 0 && _droppedUnit > 0) {
//       const remainingFraction = Math.max(0, (_nUnits - _droppedUnit) / _nUnits);
//       totalProjectCostValue = Math.round(totalProjectCostValue * remainingFraction);
//       centralSupportValue = Math.round(centralSupportValue * remainingFraction);
//       stateSupportValue = Math.round(stateSupportValue * remainingFraction);
//     }

//     const ucPct = gt(centralSupport, 0) ? Math.round(toNumber(mul(div(totalUcLakh, centralSupport), 100))) : 0;
//     const statusKey = resolveQprWorkStatusKey(u);

//     return {
//       id: u.Id,
//       unitId: u.unitId || u.unitCode || `U-${u.Id.substring(0, 6)}`,
//       unitName: u.titleOrProjectName || "Unnamed Unit",
//       projectId: u.projectId || null,
//       projectCode: u.project?.projectUniqueId || "N/A",
//       projectName: u.project?.projectName || u.titleOrProjectName || "N/A",
//       financialYear: u.project?.approvalFinancialYear?.value || null,
//       block: u.block?.name || u.blockTownName || "N/A",
//       sector: u.project?.sector?.name || "N/A",
//       district: u.district?.districtName || u.district?.name || u.block?.district?.districtName || u.block?.district?.name || "N/A",
//       stateName: u.state?.name || "N/A",
//       cgoId: u.project?.cgo?.Id || u.project?.cgoId || null,
//       cgoName: u.project?.cgo?.name || null,
//       executingAgency: u.nameOfTheExecutingDepartment || "N/A",
//       workCompletedPct: ucPct,
//       expectedDropDate: u.expectedDateOfCompletion || "",
//       unitCost: costFormatted,
//       unitCostValue: unitCostNumber,
//       centralShare: centralShareNumber,
//       stateShare: stateShareNumber,
//       totalProjectCost: totalProjectCostValue,
//       centralSupport: centralSupportValue,
//       stateSupport: stateSupportValue,
//       totalProjectCostFormatted: formatRupeesVal(totalProjectCostValue),
//       centralSupportFormatted: formatRupeesVal(centralSupportValue),
//       stateSupportFormatted: formatRupeesVal(stateSupportValue),
//       centralShareFormatted: centralShareFormatted,
//       stateShareFormatted: stateShareFormatted,
//       workStatus: statusKey,
//       isGeotagged: u.isGeotagged > 0,
//       ucReceivedLakh: toNumber(centralUcReceived),
//       pqProjectType: u.project?.pqProjectType?.name || null,
//       infrastructureType: u.project?.infrastructureType || null,
//       unitSanctioned: u.project?.nUnits != null ? Number(u.project.nUnits) : null,
//       noOfUnitsCompleted: u.noOfUnitsCompleted ?? null,
//       noOfUnitsWorkInProgress: u.noOfUnitsWorkInProgress ?? null,
//       noOfUnitsNotStarted: u.noOfUnitsNotStarted ?? null,
//       noOfUnitsTobedropped: u.noOfUnitsTobedropped ?? null,
//       unitDropped: u.droppedUnit ?? null,
//       sharingRatio: formatProjectSharingRatio(u.project?.sharingRatio) ?? null,
//     };
//   });

//   if (isBrowseMode && !isProjectFilter) {
//     // Eligible = NotStarted (geotagged allowed). WIP and Completed are not eligible.
//     const isEligible = (u) => u.workStatus === "NotStarted";
//     const getIneligibleReason = (u) => {
//       if (u.workStatus === "Completed") return "Completed";
//       if (u.workStatus === "WIP") return "Work In Progress";
//       return null;
//     };

//     // When searching: return ALL matching units (eligible + ineligible) so the
//     // frontend can show WHY a searched unit is not draggable.
//     // Sort eligible units first so they appear on page 1 without the user needing
//     // to page through Completed/WIP rows.
//     if (search) {
//       const withReason = mapped.map(u => ({
//         ...u,
//         ineligibleReason: isEligible(u) ? null : getIneligibleReason(u)
//       }));
//       withReason.sort((a, b) => {
//         const aOrder = a.ineligibleReason ? 1 : 0;
//         const bOrder = b.ineligibleReason ? 1 : 0;
//         return aOrder - bOrder;
//       });
//       return withReason;
//     }

//     // No search: SQL already filtered to eligible candidates. Safety net only.
//     return mapped.filter(isEligible);
//   }

//   return mapped;
// };
const getQprUnits = async (query, actorId) => {
  console.log("hi")
  const { search = "", unitIds, page, limit, projectId } = query;
  const isBrowseMode = !unitIds;
  const isProjectFilter = !!projectId;
  // Historical drop records may point at units that were later soft-deleted;
  // callers resolving explicit unitIds can opt in to still see them.
  const includeDeleted = !!unitIds && String(query.includeDeleted) === "true";

  let baseWhere = {
    [db.Sequelize.Op.and]: includeDeleted
      ? []
      : [{ [db.Sequelize.Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] }]
  };

  if (actorId) {
    const actor = await db.users.findByPk(actorId, {
      attributes: ["stateId", "districtId", "cgoId"],
      include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    });

    if (actor?.role?.name) {
      if (ROLE_BASED_LISTING_STATE_ROLES.includes(actor.role.name) && actor.stateId) {
        baseWhere.stateId = actor.stateId;
      } else if (ROLE_BASED_LISTING_DISTRICT_ROLES.includes(actor.role.name) && actor.districtId) {
        baseWhere.districtId = actor.districtId;
      }
      else if (ROLE_BASED_LISTING_CGO_ROLES.includes(actor.role.name) && actor.cgoId) {
        baseWhere[db.Sequelize.Op.and].push({
          "$project.cgoId$": actor.cgoId,
        });
      }
    }
  }

  if (unitIds) {
    baseWhere[db.Sequelize.Op.and].push({
      Id: { [db.Sequelize.Op.in]: unitIds.split(",") }
    });
  }

  if (projectId) {
    if (isNaN(projectId)) {
      baseWhere[db.Sequelize.Op.and].push({
        "$project.projectUniqueId$": projectId
      });
    } else {
      baseWhere[db.Sequelize.Op.and].push({ projectId });
    }
  }

  const isPaginatedEligibleListing = isBrowseMode && !search && !isProjectFilter;

  if (isBrowseMode) {
    baseWhere[db.Sequelize.Op.and].push({
      "$project.projectUniqueId$": { [db.Sequelize.Op.notILike]: "LEGACY_NULL%" }
    });
  }

  if (isPaginatedEligibleListing) {
    baseWhere[db.Sequelize.Op.and].push(
      db.sequelize.literal(`(
        "projectUnitDetails"."droppedUnit" IS NULL
        OR "projectUnitDetails"."droppedUnit" = 0
        OR (
          "project"."infrastructureType" = 'non-infra'
          AND COALESCE("projectUnitDetails"."droppedUnit", 0) < COALESCE("project"."nUnits", 0)
        )
      )`),
      { [db.Sequelize.Op.or]: [{ noOfUnitsCompleted: null }, { noOfUnitsCompleted: 0 }] },
      { [db.Sequelize.Op.or]: [{ noOfUnitsCompletedNotFunctional: null }, { noOfUnitsCompletedNotFunctional: 0 }] },
      { [db.Sequelize.Op.or]: [{ noOfUnitsFunctional: null }, { noOfUnitsFunctional: 0 }] },
      { [db.Sequelize.Op.or]: [{ noOfUnitsWorkInProgress: null }, { noOfUnitsWorkInProgress: 0 }] },
      { [db.Sequelize.Op.or]: [
          { nigraniCurrentStatus: null },
          db.sequelize.where(
            db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.nigraniCurrentStatus")),
            { [db.Sequelize.Op.notIn]: ["completed", "wip"] }
          )
        ] }
    );
  }

  const includeBlock = [
    {
      model: db.projects,
      as: "project",
      required: true,
      attributes: ["projectUniqueId", "projectName", "cgoId", "infrastructureType", "nUnits", "droppedUnitsNumber", "unitDropped", "msdpItemsName"],
      include: [
        {
          model: db.refStatuses,
          as: "refStatus",
          required: true,
          attributes: [],
          where: { name: { [db.Sequelize.Op.in]: ["APPROVED", "APPROVED BY SLC"] } }
        },
        {
          model: db.sectors,
          as: "sector",
          attributes: ["name"]
        },
        {
          model: db.cgos,
          as: "cgo",
          attributes: ["Id", "name"],
          required: false,
        },
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: ["centralSupport", "stateSupport", "totalProjectCost", "totalCentralUcReceived", "central_share_bill", "total_central_release"]
        },
        {
          model: db.sharingRatios,
          as: "sharingRatio",
          attributes: ["central_share", "state_share"]
        },
        {
          model: db.financialYears,
          as: "approvalFinancialYear",
          attributes: ["value"],
          required: false
        },
        {
          model: db.pqProjectTypes,
          as: "pqProjectType",
          attributes: ["name"],
          required: false,
        }
      ]
    },
    {
      model: db.districts,
      as: "district",
      attributes: ["name", "districtName"]
    },
    {
      model: db.blocks,
      as: "block",
      attributes: ["name"],
      include: [{
        model: db.districts,
        as: "district",
        attributes: ["name", "districtName"],
        required: false
      }]
    },
    {
      model: db.states,
      as: "state",
      attributes: ["name"]
    }
  ];

  if (search) {
    const searchLower = search.toLowerCase();
    baseWhere[db.Sequelize.Op.or] = [
      db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.unitId")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
      db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.unitCode")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
      db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.titleOrProjectName")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
      db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("project.projectUniqueId")), { [db.Sequelize.Op.like]: `%${searchLower}%` }),
      db.sequelize.where(db.sequelize.fn("LOWER", db.sequelize.col("projectUnitDetails.Id")), { [db.Sequelize.Op.like]: `%${searchLower}%` })
    ];
  }

  const parsedPage = parseInt(page) || 1;
  const parsedLimit = parseInt(limit) || (isProjectFilter ? 500 : 100);
  const offset = (parsedPage - 1) * parsedLimit;

  const units = await db.projectUnitDetails.findAll({
    where: baseWhere,
    include: includeBlock,
    ...(isPaginatedEligibleListing || isProjectFilter ? { limit: parsedLimit, offset } : {}),
    order: [["createdAt", "DESC"]]
  });

  // NEW: for infra projects, compute effective (non-dropped) cost totals live
  // from all of the project's units — financialDetails on the project record
  // is stale (reflects the original, pre-drop total). Batched once per query
  // across all distinct infra project IDs present in this result set.
  // Same rule as the project detail API (getProjectUnitAttachmentUsersByUniqueId) and
  // project-stats: infra/central projects with a dropped unit use the live cost of their
  // still-active units (stored totals miss drops approved since migration); everything
  // else uses the stored financialDetails, which already cover only active units.
  const isInfraLike = (type) => type === "infra" || type === "central";
  const infraProjectIds = [
    ...new Set(
      units
        .filter((u) => isInfraLike(u.project?.infrastructureType) && u.projectId)
        .map((u) => u.projectId)
    ),
  ];

  const effectiveFinancialByProjectId = new Map();
  if (infraProjectIds.length) {
    const infraUnitRows = await db.projectUnitDetails.findAll({
      where: {
        projectId: { [db.Sequelize.Op.in]: infraProjectIds },
        [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
      },
      attributes: ["projectId", "centralShare", "stateShare", "unitCost", "droppedUnit"],
      raw: true,
    });

    const sums = new Map();
    const projectsWithDrops = new Set();
    for (const row of infraUnitRows) {
      if (row.droppedUnit === 1) {
        projectsWithDrops.add(row.projectId);
        continue;
      }
      const centralShare = D(row.centralShare);
      const stateShare = D(row.stateShare);
      const unitCost = row.unitCost != null && row.unitCost !== ""
        ? D(row.unitCost)
        : add(centralShare, stateShare);

      const existing = sums.get(row.projectId) || {
        totalProjectCost: D(0),
        centralSupport: D(0),
        stateSupport: D(0),
      };
      existing.totalProjectCost = add(existing.totalProjectCost, unitCost);
      existing.centralSupport = add(existing.centralSupport, centralShare);
      existing.stateSupport = add(existing.stateSupport, stateShare);
      sums.set(row.projectId, existing);
    }
    for (const projectId of projectsWithDrops) {
      effectiveFinancialByProjectId.set(
        projectId,
        sums.get(projectId) || { totalProjectCost: D(0), centralSupport: D(0), stateSupport: D(0) }
      );
    }
  }

  const mapped = units.map(u => {
    let unitCostValue = D(0);
    if (u.unitCost) {
      unitCostValue = D(u.unitCost);
    }

    const isLakhs = lt(unitCostValue, 10000);
    if (isLakhs) {
      unitCostValue = lakhsToRupees(unitCostValue);
    }

    // Live totals for infra/central projects with a dropped unit; non-infra: stored totals
    // less drops approved since migration (applyNonInfraNewDrops); stored otherwise
    const storedFin = u.project?.financialDetails;
    const fin = effectiveFinancialByProjectId.get(u.projectId) || (
      u.project?.infrastructureType === "non-infra" && storedFin
        ? applyNonInfraNewDrops(
            {
              totalProjectCost: storedFin.totalProjectCost,
              centralSupport: storedFin.centralSupport,
              stateSupport: storedFin.stateSupport,
            },
            { unitCost: u.unitCost, droppedTotal: u.droppedUnit, legacyDropped: u.project.unitDropped }
          )
        : storedFin
    );

    const centralSupport = D(fin?.centralSupport);
    const stateSupport = D(fin?.stateSupport);
    const totalProjectCost = D(fin?.totalProjectCost);
    // UC received always comes from raw financialDetails — real disbursed
    // amount, not derived from live unit sums.
    const centralUcReceived = D(u.project?.financialDetails?.totalCentralUcReceived);
    const sparshCentralLakh = rupeesToLakhs(u.project?.financialDetails?.central_share_bill);
    const totalUcLakh = add(centralUcReceived, sparshCentralLakh);

    let centralShare = D(0);
    let stateShare = D(0);

    if (gt(totalProjectCost, 0) && (gt(centralSupport, 0) || gt(stateSupport, 0))) {
      centralShare = mul(unitCostValue, div(centralSupport, totalProjectCost));
      stateShare = mul(unitCostValue, div(stateSupport, totalProjectCost));
    } else {
      const sr = u.project?.sharingRatio;
      if (sr && sr.central_share !== null && sr.state_share !== null) {
        const totalShareRatio = add(sr.central_share, sr.state_share);
        if (gt(totalShareRatio, 0)) {
          centralShare = mul(unitCostValue, div(sr.central_share, totalShareRatio));
          stateShare = mul(unitCostValue, div(sr.state_share, totalShareRatio));
        }
      } else {
        const stateName = u.state?.name || "";
        const defaultRatio = getDefaultSharingRatioForState(stateName);
        const totalShareRatio = add(defaultRatio.central, defaultRatio.state);
        centralShare = mul(unitCostValue, div(defaultRatio.central, totalShareRatio));
        stateShare = mul(unitCostValue, div(defaultRatio.state, totalShareRatio));
      }
    }

    const formatRupeesVal = (val) => {
      return "₹" + toNumber(val).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const unitCostNumber = toNumber(unitCostValue);
    const centralShareNumber = toNumber(centralShare);
    const stateShareNumber = toNumber(stateShare);
    const costFormatted = formatRupeesVal(unitCostNumber);
    const centralShareFormatted = formatRupeesVal(centralShareNumber);
    const stateShareFormatted = formatRupeesVal(stateShareNumber);

    // No drop-ratio scaling for non-infra: the stored totals already cover only the
    // active units (e.g. BRWC20090014: 567 active x 3 lakh = 1701), and scaling them by
    // (nUnits - dropped) / nUnits again showed 964 lakh instead of 1701.
    const totalProjectCostValue = toNumber(lakhsToRupees(totalProjectCost));
    const centralSupportValue = toNumber(lakhsToRupees(centralSupport));
    const stateSupportValue = toNumber(lakhsToRupees(stateSupport));

    const ucPct = gt(centralSupport, 0) ? Math.round(toNumber(mul(div(totalUcLakh, centralSupport), 100))) : 0;
    const statusKey = resolveQprWorkStatusKey(u);

    return {
      id: u.Id,
      unitId: u.unitId || u.unitCode || `U-${u.Id.substring(0, 6)}`,
      unitName: u.titleOrProjectName || "Unnamed Unit",
      projectId: u.projectId || null,
      projectCode: u.project?.projectUniqueId || "N/A",
      projectName: u.project?.projectName || u.titleOrProjectName || "N/A",
      financialYear: u.project?.approvalFinancialYear?.value || null,
      block: u.block?.name || u.blockTownName || "N/A",
      sector: u.project?.sector?.name || "N/A",
      district: u.district?.districtName || u.district?.name || u.block?.district?.districtName || u.block?.district?.name || "N/A",
      stateId: u.stateId || null,
      stateName: u.state?.name || "N/A",
      cgoId: u.project?.cgo?.Id || u.project?.cgoId || null,
      cgoName: u.project?.cgo?.name || null,
      executingAgency: u.nameOfTheExecutingDepartment || "N/A",
      workCompletedPct: ucPct,
      expectedDropDate: u.expectedDateOfCompletion || "",
      unitCost: costFormatted,
      unitCostValue: unitCostNumber,
      centralShare: centralShareNumber,
      stateShare: stateShareNumber,
      totalProjectCost: totalProjectCostValue,
      centralSupport: centralSupportValue,
      stateSupport: stateSupportValue,
      totalProjectCostFormatted: formatRupeesVal(totalProjectCostValue),
      centralSupportFormatted: formatRupeesVal(centralSupportValue),
      stateSupportFormatted: formatRupeesVal(stateSupportValue),
      centralShareFormatted: centralShareFormatted,
      stateShareFormatted: stateShareFormatted,
      workStatus: statusKey,
      isGeotagged: u.isGeotagged > 0,
      ucReceivedLakh: toNumber(centralUcReceived),
      centralReleaseLakh: toNumber(D(u.project?.financialDetails?.total_central_release)),
      projectTypeName: u.project?.msdpItemsName || null,
      pqProjectType: u.project?.pqProjectType?.name || null,
      infrastructureType: u.project?.infrastructureType || null,
      unitSanctioned: u.project?.nUnits != null ? Number(u.project.nUnits) : null,
      droppedUnitsNumber: u.project?.droppedUnitsNumber != null ? Number(u.project.droppedUnitsNumber) : 0,
      noOfUnitsCompleted: u.noOfUnitsCompleted ?? null,
      noOfUnitsWorkInProgress: u.noOfUnitsWorkInProgress ?? null,
      noOfUnitsNotStarted: u.noOfUnitsNotStarted ?? null,
      noOfUnitsTobedropped: u.noOfUnitsTobedropped ?? null,
      unitDropped: u.droppedUnit ?? null,
      sharingRatio: formatProjectSharingRatio(u.project?.sharingRatio) ?? null,
    };
  });

  if (isBrowseMode && !isProjectFilter) {
    const isEligible = (u) => u.workStatus === "NotStarted";
    const getIneligibleReason = (u) => {
      if (u.workStatus === "Completed") return "Completed";
      if (u.workStatus === "WIP") return "Work In Progress";
      return null;
    };

    if (search) {
      const withReason = mapped.map(u => ({
        ...u,
        ineligibleReason: isEligible(u) ? null : getIneligibleReason(u)
      }));
      withReason.sort((a, b) => {
        const aOrder = a.ineligibleReason ? 1 : 0;
        const bOrder = b.ineligibleReason ? 1 : 0;
        return aOrder - bOrder;
      });
      return withReason;
    }

    return mapped.filter(isEligible);
  }

  return mapped;
};
// const getQprProjectStats = async (query = {}, actorId) => {
//   const parsedPage = Math.max(1, parseInt(query.page) || 1);
//   const parsedLimit = Math.min(200, Math.max(1, parseInt(query.limit) || 100));
//   const offset = (parsedPage - 1) * parsedLimit;

//   const replacements = { limit: parsedLimit, offset };
//   let stateFilter = "";
//   let searchFilter = "";
//   let hideFlagsFilter = "";
//   let cgosFilter = "";
//   let cgoIdFilter = "";

//   if (actorId) {
//     const actor = await db.users.findByPk(actorId, {
//       attributes: ["stateId"],
//       include: [{ model: db.roles, as: "role", attributes: ["name"] }],
//     });
//     if (actor?.role?.name && ROLE_BASED_LISTING_STATE_ROLES.includes(actor.role.name) && actor.stateId) {
//       stateFilter = `AND pu."stateId" = :stateId`;
//       replacements.stateId = actor.stateId;
//       // CGOS projects are central-only — state users should not see them
//       cgosFilter = `AND p."projectUniqueId" NOT ILIKE 'CGOS%'`;
//     }
//   }

//   if (query.search && query.search.trim()) {
//     searchFilter = `AND (p."projectUniqueId" ILIKE :search OR p."projectName" ILIKE :search)`;
//     replacements.search = `%${query.search.trim()}%`;
//   }

//   if (query.cgoId && String(query.cgoId).trim()) {
//     cgoIdFilter = `AND p."cgoId" = :cgoId`;
//     replacements.cgoId = String(query.cgoId).trim();
//   }

//   if (parseBooleanQueryFilter(query.hideCgoProjects) === true) {
//     cgoIdFilter = `AND p."cgoId" IS NULL`;
//   }

//   // Same hide flags as list-by-role / filterProjects.
//   const hideFlagColumnMap = [
//     ["hideActivePostSnaUcProjects", "hasActivePostSnaUc"],
//     ["hideActiveUcReconciliationProjects", "hasActiveUcReconciliation"],
//     ["hideActiveTenderReconciliationProjects", "hasActiveTenderReconciliation"],
//     ["hideActiveQprDropsProjects", "hasActiveQprDrops"],
//     ["hideActiveSparshBillsProjects", "hasActiveSparshBills"],
//   ];
//   for (const [queryKey, column] of hideFlagColumnMap) {
//     if (parseBooleanQueryFilter(query[queryKey]) === true) {
//       hideFlagsFilter += ` AND p."${column}" = false`;
//     }
//   }

//   // Base filter: exclude soft-deleted units, LEGACY_NULL/null-coded projects, and CGOS for state roles.
//   // droppedUnit is NOT filtered here — handled via CASE + HAVING so fully-dropped projects
//   // are excluded while partially-dropped projects still appear.
//   const baseFilter = `(pu."isDeleted" IS NULL OR pu."isDeleted" = 0)
//     AND p."projectUniqueId" IS NOT NULL
//     AND TRIM(p."projectUniqueId") != ''
//     AND p."projectUniqueId" NOT ILIKE 'LEGACY_NULL%'
//     ${cgosFilter}
//     ${cgoIdFilter}
//     ${stateFilter}
//     ${searchFilter}
//     ${hideFlagsFilter}`;

//   // HAVING: only show projects that still have at least 1 active unit.
//   // "Active" mirrors resolveQprWorkStatusKey: droppedUnit=0 is the normal case;
//   // legacy aggregate rows (droppedUnit>0 on a single row) are still active when
//   // they carry completed or WIP counts. When ministry approves an individual drop
//   // → droppedUnit=1 with no completion counts → disappears. Rejected → restored.
//   // Non-infra: a row with droppedUnit>0 is still active when nUnits-droppedUnit>0
//   // (more units remain to be dropped in a future batch).
//   const isActiveExpr = `(
//     (pu."droppedUnit" IS NULL OR pu."droppedUnit" = 0)
//     OR COALESCE(pu."noOfUnitsCompleted"::int,0)+COALESCE(pu."noOfUnitsCompletedNotFunctional"::int,0)+COALESCE(pu."noOfUnitsFunctional"::int,0) > 0
//     OR COALESCE(pu."noOfUnitsWorkInProgress"::int,0) > 0
//     OR (p."infrastructureType" = 'non-infra' AND COALESCE(pu."droppedUnit"::int,0) < COALESCE(p."nUnits"::int,0))
//   )`;
//   const havingClause = `HAVING COUNT(CASE WHEN ${isActiveExpr} THEN 1 END) > 0`;

//   // Total count — subquery with HAVING to match the same visibility rules as the data query
//   const countRows = await db.sequelize.query(
//     `SELECT COUNT(*) AS total FROM (
//        SELECT pu."projectId"
//        FROM "projectUnitDetails" pu
//        INNER JOIN projects p ON pu."projectId" = p."Id"
//        WHERE ${baseFilter}
//        GROUP BY pu."projectId"
//        ${havingClause}
//      ) sub`,
//     { replacements, type: db.Sequelize.QueryTypes.SELECT }
//   );
//   const total = parseInt(countRows[0]?.total) || 0;

//   // Aggregated stats per project — fully computed in SQL.
//   // grandTotal = ALL units (including dropped); used to compute per-unit cost.
//   // total (non-dropped) drives status counts and adjusted financials.
//   const rows = await db.sequelize.query(
//     `SELECT
//        pu."projectId",
//        p."projectUniqueId"                                                                    AS "projectCode",
//        p."projectName",
//        c."Id"                                                                                 AS "cgoId",
//        c."name"                                                                               AS "cgoName",
//        pqpt."name"                                                                            AS "pqProjectType",
//        p."infrastructureType",
//        p."hasActivePostSnaUc",
//        p."hasActiveUcReconciliation",
//        p."hasActiveTenderReconciliation",
//        p."hasActiveQprDrops",
//        p."hasActiveSparshBills",
//        pfd."centralSupport",
//        pfd."totalProjectCost",
//        pfd."totalCentralUcReceived",
//        pfd."central_share_bill",
//        STRING_AGG(DISTINCT COALESCE(
//          NULLIF(TRIM(d."districtName"), ''), d."name",
//          NULLIF(TRIM(bd."districtName"), ''), bd."name"
//        ), ',')                                                                                AS districts,
//        COUNT(*)::int                                                                           AS "grandTotal",
//        COUNT(CASE WHEN ${isActiveExpr} THEN 1 END)::int                                        AS total,
//        COUNT(CASE WHEN NOT ${isActiveExpr} THEN 1 END)::int                                   AS dropped,
//        COUNT(CASE WHEN ${isActiveExpr} AND (
//            COALESCE(pu."noOfUnitsCompleted"::int, 0)
//            + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
//            + COALESCE(pu."noOfUnitsFunctional"::int, 0) > 0
//            OR LOWER(COALESCE(pu."nigraniCurrentStatus", '')) = 'completed')
//          THEN 1 END)::int                                                                      AS completed,
//        COUNT(CASE WHEN ${isActiveExpr} AND (
//            COALESCE(pu."noOfUnitsCompleted"::int, 0)
//            + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
//            + COALESCE(pu."noOfUnitsFunctional"::int, 0) = 0
//            AND LOWER(COALESCE(pu."nigraniCurrentStatus", '')) != 'completed') AND (
//            COALESCE(pu."noOfUnitsWorkInProgress"::int, 0) > 0
//            OR LOWER(COALESCE(pu."nigraniCurrentStatus", '')) = 'wip')
//          THEN 1 END)::int                                                                      AS wip,
//        COUNT(CASE WHEN ${isActiveExpr} AND (
//            COALESCE(pu."noOfUnitsCompleted"::int, 0)
//            + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
//            + COALESCE(pu."noOfUnitsFunctional"::int, 0) = 0
//            AND COALESCE(pu."noOfUnitsWorkInProgress"::int, 0) = 0
//            AND LOWER(COALESCE(pu."nigraniCurrentStatus", '')) NOT IN ('completed', 'wip'))
//          THEN 1 END)::int                                                                      AS "notStarted",
//        COUNT(CASE WHEN ${isActiveExpr}
//          AND COALESCE(pu."isGeotagged"::int, 0) > 0
//          THEN 1 END)::int                                                                      AS geotagged,
//        COALESCE(SUM(COALESCE(pu."noOfUnitsCompleted"::int, 0)), 0)::int                        AS "sumNoOfUnitsCompleted",
//        COALESCE(SUM(COALESCE(pu."noOfUnitsWorkInProgress"::int, 0)), 0)::int                   AS "sumNoOfUnitsWorkInProgress",
//        COALESCE(SUM(COALESCE(pu."noOfUnitsNotStarted"::int, 0)), 0)::int                       AS "sumNoOfUnitsNotStarted",
//        COALESCE(SUM(COALESCE(pu."noOfUnitsTobedropped"::int, 0)), 0)::int                      AS "sumNoOfUnitsTobedropped",
//        COALESCE(SUM(COALESCE(pu."droppedUnit"::int, 0)), 0)::int                               AS "sumDroppedUnit",
//        MAX(p."nUnits"::numeric)                                                                AS "nUnits",
//        MAX(sr."central_share"::numeric)                                                        AS "srCentral",
//        MAX(sr."state_share"::numeric)                                                          AS "srState"
//      FROM "projectUnitDetails" pu
//      INNER JOIN projects p ON pu."projectId" = p."Id"
//      LEFT JOIN cgos c ON p."cgoId" = c."Id"
//      LEFT JOIN "pqProjectTypes" pqpt ON p."pqProjectTypeId" = pqpt."Id"
//      LEFT JOIN "projectFinancialDetails" pfd ON p."Id" = pfd."projectId"
//      LEFT JOIN "sharingRatios" sr ON p."sharingRatioId" = sr."Id"
//      LEFT JOIN districts d ON pu."districtId" = d."Id"
//      LEFT JOIN blocks b ON pu."blockId" = b."Id"
//      LEFT JOIN districts bd ON b."districtId" = bd."Id"
//      WHERE ${baseFilter}
//      GROUP BY pu."projectId", p."projectUniqueId", p."projectName",
//               c."Id", c."name", pqpt."name", p."infrastructureType",
//               p."hasActivePostSnaUc", p."hasActiveUcReconciliation",
//               p."hasActiveTenderReconciliation", p."hasActiveQprDrops",
//               p."hasActiveSparshBills",
//               pfd."centralSupport", pfd."totalProjectCost",
//               pfd."totalCentralUcReceived", pfd."central_share_bill"
//      ${havingClause}
//      ORDER BY p."projectUniqueId" ASC
//      LIMIT :limit OFFSET :offset`,
//     { replacements, type: db.Sequelize.QueryTypes.SELECT }
//   );

//   const data = rows.map(row => {
//     const originalCs = D(row.centralSupport);
//     const originalTotalCost = D(row.totalProjectCost);
//     const grandTotal = D(row.grandTotal);
//     const nonDropped = D(row.total);

//     const dropRatio = gt(grandTotal, 0) ? div(nonDropped, grandTotal) : D(1);
//     //const cs = mul(originalCs, dropRatio);
//     //const totalCostLakh = mul(originalTotalCost, dropRatio);
//     const cs = originalCs;
//     const totalCostLakh = originalTotalCost;

//     const snaUc = D(row.totalCentralUcReceived);
//     // central_share_bill is the exact central-only portion of the billed
//     // amount already tracked on the project — not an approximation via the
//     // centralSupport/totalProjectCost ratio applied to the gross total.
//     const sparshUc = rupeesToLakhs(row.central_share_bill);
//     const totalUcLakh = add(snaUc, sparshUc);
//     const notStarted = toNumber(row.notStarted);

//     let maxDroppable; 
//     let sumWipNs;  
//     if (row.infrastructureType === "non-infra") {
//        sumWipNs = row?.sumNoOfUnitsWorkInProgress + row?.sumNoOfUnitsNotStarted;

//       // Non-infra: same formula as infra — nUnits maps to grandTotal, (nUnits - dropped) maps to nonDropped.
//       const nUnits = D(row.nUnits ?? 0);
//       const actualDropped = D(row.sumDroppedUnit ?? 0);
//       const nonDropped = sub(nUnits, actualDropped);
//       console.log({
//         nUnits: toNumber(nUnits),
//         actualDropped: toNumber(actualDropped),
//         nonDropped: toNumber(nonDropped),
//         originalCs: toNumber(originalCs),
//         totalUcLakh: toNumber(totalUcLakh),
//       });
//       if (gt(nUnits, 0) && gt(originalCs, 0)) {
//         const perUnitCostLakh = div(originalCs, nUnits);
//         const unitsCoveredByUc = Math.ceil(toNumber(div(totalUcLakh, perUnitCostLakh)));
//         maxDroppable = toNumber(max(0, sub(nonDropped, unitsCoveredByUc))) > sumWipNs ? sumWipNs : toNumber(max(0, sub(nonDropped, unitsCoveredByUc)));
//           console.log({
//   perUnitCostLakh: toNumber(perUnitCostLakh),
//   unitsCoveredByUc,
// });
//       } else {
//         maxDroppable = toNumber(nonDropped) > sumWipNs ? sumWipNs : toNumber(nonDropped) > sumWipNs;
//       }
//     } else if (gt(grandTotal, 0) && gt(originalCs, 0)) {
//       sumWipNs = row?.wip + notStarted;
//       const perUnitCostLakh = div(originalCs, grandTotal);
//       const unitsCoveredByUc = Math.ceil(toNumber(div(totalUcLakh, perUnitCostLakh)));
//       maxDroppable = toNumber(max(0, sub(nonDropped, unitsCoveredByUc))) > sumWipNs ? sumWipNs : toNumber(max(0, sub(nonDropped, unitsCoveredByUc)));
//     } else {
//       maxDroppable = notStarted;
//     }
//     return {
//       projectId: row.projectId,
//       projectCode: row.projectCode || "N/A",
//       projectName: row.projectName || "N/A",
//       pqProjectType: row.pqProjectType || null,
//       infrastructureType: row.infrastructureType || null,
//       unitSanctioned: row.nUnits != null ? Number(row.nUnits) : null,
//       sumNoOfUnitsCompleted: row.sumNoOfUnitsCompleted || 0,
//       sumNoOfUnitsWorkInProgress: row.sumNoOfUnitsWorkInProgress || 0,
//       sumNoOfUnitsNotStarted: row.sumNoOfUnitsNotStarted || 0,
//       sumNoOfUnitsTobedropped: row.sumNoOfUnitsTobedropped || 0,
//       sumUnitDropped: row.sumDroppedUnit || 0,
//       cgoId: row.cgoId || null,
//       cgo: row.cgoId
//         ? { Id: row.cgoId, name: row.cgoName || null }
//         : null,
//       hasActivePostSnaUc: Boolean(row.hasActivePostSnaUc),
//       hasActiveUcReconciliation: Boolean(row.hasActiveUcReconciliation),
//       hasActiveTenderReconciliation: Boolean(row.hasActiveTenderReconciliation),
//       hasActiveQprDrops: Boolean(row.hasActiveQprDrops),
//       hasActiveSparshBills: Boolean(row.hasActiveSparshBills),
//       districts: row.districts ? row.districts.split(",").filter(Boolean) : [],
//       centralSupportLakh: toNumber(cs),
//       stateSupportLakh: toNumber(sub(totalCostLakh, cs)),
//       totalProjectCostLakh: toNumber(totalCostLakh),
//       snaUcReceivedLakh: toNumber(snaUc),
//       sparshUcLakh: toNumber(sparshUc),
//       totalUcLakh: toNumber(totalUcLakh),
//       grandTotal: toNumber(grandTotal),
//       total: toNumber(nonDropped),
//       dropped: row.dropped || 0,
//       completed: row.completed || 0,
//       wip: row.wip || 0,
//       notStarted,
//       geotagged: row.geotagged || 0,
//       eligible: notStarted,
//       maxDroppable,
//       sharingRatio: formatProjectSharingRatio({ central_share: row.srCentral, state_share: row.srState }) ?? null,
//     };
//   });

//   return {
//     data,
//     pagination: {
//       page: parsedPage,
//       limit: parsedLimit,
//       total,
//       totalPages: Math.ceil(total / parsedLimit),
//     },
//   };
// };

const getQprProjectStats = async (query = {}, actorId) => {
  const parsedPage = Math.max(1, parseInt(query.page) || 1);
  const parsedLimit = Math.min(200, Math.max(1, parseInt(query.limit) || 100));
  const offset = (parsedPage - 1) * parsedLimit;

  const replacements = { limit: parsedLimit, offset };
  let stateFilter = "";
  let searchFilter = "";
  let hideFlagsFilter = "";
  let cgosFilter = "";
  let cgoIdFilter = "";

  if (actorId) {
    const actor = await db.users.findByPk(actorId, {
      attributes: ["stateId"],
      include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    });
    if (actor?.role?.name && ROLE_BASED_LISTING_STATE_ROLES.includes(actor.role.name) && actor.stateId) {
      stateFilter = `AND pu."stateId" = :stateId`;
      replacements.stateId = actor.stateId;
      // CGOS projects are central-only — state users should not see them
      cgosFilter = `AND p."projectUniqueId" NOT ILIKE 'CGOS%'`;
    }
  }

  if (query.search && query.search.trim()) {
    searchFilter = `AND (p."projectUniqueId" ILIKE :search OR p."projectName" ILIKE :search)`;
    replacements.search = `%${query.search.trim()}%`;
  }

  if (query.cgoId && String(query.cgoId).trim()) {
    cgoIdFilter = `AND p."cgoId" = :cgoId`;
    replacements.cgoId = String(query.cgoId).trim();
  }

  if (parseBooleanQueryFilter(query.hideCgoProjects) === true) {
    cgoIdFilter = `AND p."cgoId" IS NULL`;
  }

  // Same hide flags as list-by-role / filterProjects.
  const hideFlagColumnMap = [
    ["hideActivePostSnaUcProjects", "hasActivePostSnaUc"],
    ["hideActiveUcReconciliationProjects", "hasActiveUcReconciliation"],
    ["hideActiveTenderReconciliationProjects", "hasActiveTenderReconciliation"],
    ["hideActiveQprDropsProjects", "hasActiveQprDrops"],
    ["hideActiveSparshBillsProjects", "hasActiveSparshBills"],
  ];
  for (const [queryKey, column] of hideFlagColumnMap) {
    if (parseBooleanQueryFilter(query[queryKey]) === true) {
      hideFlagsFilter += ` AND p."${column}" = false`;
    }
  }

  // Base filter: exclude soft-deleted units, LEGACY_NULL/null-coded projects, and CGOS for state roles.
  // droppedUnit is NOT filtered here — handled via CASE + HAVING so fully-dropped projects
  // are excluded while partially-dropped projects still appear.
  const baseFilter = `(pu."isDeleted" IS NULL OR pu."isDeleted" = 0)
    AND p."projectUniqueId" IS NOT NULL
    AND TRIM(p."projectUniqueId") != ''
    AND p."projectUniqueId" NOT ILIKE 'LEGACY_NULL%'
    ${cgosFilter}
    ${cgoIdFilter}
    ${stateFilter}
    ${searchFilter}
    ${hideFlagsFilter}`;

  // HAVING: only show projects that still have at least 1 active unit.
  // "Active" mirrors resolveQprWorkStatusKey: droppedUnit=0 is the normal case;
  // legacy aggregate rows (droppedUnit>0 on a single row) are still active when
  // they carry completed or WIP counts. When ministry approves an individual drop
  // → droppedUnit=1 with no completion counts → disappears. Rejected → restored.
  // Non-infra: a row with droppedUnit>0 is still active when nUnits-droppedUnit>0
  // (more units remain to be dropped in a future batch).
  const isActiveExpr = `(
    (pu."droppedUnit" IS NULL OR pu."droppedUnit" = 0)
    OR COALESCE(pu."noOfUnitsCompleted"::int,0)+COALESCE(pu."noOfUnitsCompletedNotFunctional"::int,0)+COALESCE(pu."noOfUnitsFunctional"::int,0) > 0
    OR COALESCE(pu."noOfUnitsWorkInProgress"::int,0) > 0
    OR (p."infrastructureType" = 'non-infra' AND COALESCE(pu."droppedUnit"::int,0) < COALESCE(p."nUnits"::int,0))
  )`;
  const havingClause = `HAVING COUNT(CASE WHEN ${isActiveExpr} THEN 1 END) > 0`;

  // Total count — subquery with HAVING to match the same visibility rules as the data query
  const countRows = await db.sequelize.query(
    `SELECT COUNT(*) AS total FROM (
       SELECT pu."projectId"
       FROM "projectUnitDetails" pu
       INNER JOIN projects p ON pu."projectId" = p."Id"
       WHERE ${baseFilter}
       GROUP BY pu."projectId"
       ${havingClause}
     ) sub`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );
  const total = parseInt(countRows[0]?.total) || 0;

  // Aggregated stats per project — fully computed in SQL.
  // grandTotal = ALL units (including dropped); used only for display/reference now.
  // total (non-dropped) drives status counts, and (as of the fix below) also
  // drives the per-unit-cost rate used for maxDroppable.
  const rows = await db.sequelize.query(
    `SELECT
       pu."projectId",
       p."projectUniqueId"                                                                    AS "projectCode",
       p."projectName",
       c."Id"                                                                                 AS "cgoId",
       c."name"                                                                               AS "cgoName",
       pqpt."name"                                                                            AS "pqProjectType",
       p."infrastructureType",
       p."hasActivePostSnaUc",
       p."hasActiveUcReconciliation",
       p."hasActiveTenderReconciliation",
       p."hasActiveQprDrops",
       p."hasActiveSparshBills",
       pfd."centralSupport",
       pfd."stateSupport",
       pfd."topupShare",
       pfd."totalProjectCost",
       pfd."totalCentralUcReceived",
       pfd."central_share_bill",
       STRING_AGG(DISTINCT COALESCE(
         NULLIF(TRIM(d."districtName"), ''), d."name",
         NULLIF(TRIM(bd."districtName"), ''), bd."name"
       ), ',')                                                                                AS districts,
       COUNT(*)::int                                                                           AS "grandTotal",
       COUNT(CASE WHEN ${isActiveExpr} THEN 1 END)::int                                        AS total,
       COUNT(CASE WHEN NOT ${isActiveExpr} THEN 1 END)::int                                   AS dropped,
       COUNT(CASE WHEN ${isActiveExpr} AND (
           COALESCE(pu."noOfUnitsCompleted"::int, 0)
           + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
           + COALESCE(pu."noOfUnitsFunctional"::int, 0) > 0
           OR LOWER(COALESCE(pu."nigraniCurrentStatus", '')) = 'completed')
         THEN 1 END)::int                                                                      AS completed,
       COUNT(CASE WHEN ${isActiveExpr} AND (
           COALESCE(pu."noOfUnitsCompleted"::int, 0)
           + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
           + COALESCE(pu."noOfUnitsFunctional"::int, 0) = 0
           AND LOWER(COALESCE(pu."nigraniCurrentStatus", '')) != 'completed') AND (
           COALESCE(pu."noOfUnitsWorkInProgress"::int, 0) > 0
           OR LOWER(COALESCE(pu."nigraniCurrentStatus", '')) = 'wip')
         THEN 1 END)::int                                                                      AS wip,
       COUNT(CASE WHEN ${isActiveExpr} AND (
           COALESCE(pu."noOfUnitsCompleted"::int, 0)
           + COALESCE(pu."noOfUnitsCompletedNotFunctional"::int, 0)
           + COALESCE(pu."noOfUnitsFunctional"::int, 0) = 0
           AND COALESCE(pu."noOfUnitsWorkInProgress"::int, 0) = 0
           AND LOWER(COALESCE(pu."nigraniCurrentStatus", '')) NOT IN ('completed', 'wip'))
         THEN 1 END)::int                                                                      AS "notStarted",
       COUNT(CASE WHEN ${isActiveExpr}
         AND COALESCE(pu."isGeotagged"::int, 0) > 0
         THEN 1 END)::int                                                                      AS geotagged,
       COALESCE(SUM(COALESCE(pu."noOfUnitsCompleted"::int, 0)), 0)::int                        AS "sumNoOfUnitsCompleted",
       COALESCE(SUM(COALESCE(pu."noOfUnitsWorkInProgress"::int, 0)), 0)::int                   AS "sumNoOfUnitsWorkInProgress",
       COALESCE(SUM(COALESCE(pu."noOfUnitsNotStarted"::int, 0)), 0)::int                       AS "sumNoOfUnitsNotStarted",
       COALESCE(SUM(COALESCE(pu."noOfUnitsTobedropped"::int, 0)), 0)::int                      AS "sumNoOfUnitsTobedropped",
       COALESCE(SUM(COALESCE(pu."droppedUnit"::int, 0)), 0)::int                               AS "sumDroppedUnit",
       MAX(p."nUnits"::numeric)                                                                AS "nUnits",
       -- Live cost of the units still active (same rule as the project detail API,
       -- getProjectUnitAttachmentUsersByUniqueId): used for infra/central projects with a dropped unit
       BOOL_OR(pu."droppedUnit" = 1)                                                           AS "hasDroppedUnit",
       -- Non-infra: drops migrated from the old portal (already out of the stored cost) and
       -- the unit cost, to deduct only drops approved since (see applyNonInfraNewDrops)
       MAX(COALESCE(p."unitDropped", 0)::numeric)                                              AS "legacyDropped",
       MAX(pu."unitCost"::numeric)                                                             AS "unitCostMax",
       SUM(CASE WHEN pu."droppedUnit" IS DISTINCT FROM 1 THEN COALESCE(pu."unitCost"::numeric,
           COALESCE(pu."centralShare"::numeric, 0) + COALESCE(pu."stateShare"::numeric, 0)) END) AS "liveTotalCost",
       SUM(CASE WHEN pu."droppedUnit" IS DISTINCT FROM 1
           THEN COALESCE(pu."centralShare"::numeric, 0) END)                                  AS "liveCentralSupport",
       SUM(CASE WHEN pu."droppedUnit" IS DISTINCT FROM 1
           THEN COALESCE(pu."stateShare"::numeric, 0) END)                                    AS "liveStateSupport",
       MAX(sr."central_share"::numeric)                                                        AS "srCentral",
       MAX(sr."state_share"::numeric)                                                          AS "srState"
     FROM "projectUnitDetails" pu
     INNER JOIN projects p ON pu."projectId" = p."Id"
     LEFT JOIN cgos c ON p."cgoId" = c."Id"
     LEFT JOIN "pqProjectTypes" pqpt ON p."pqProjectTypeId" = pqpt."Id"
     LEFT JOIN "projectFinancialDetails" pfd ON p."Id" = pfd."projectId"
     LEFT JOIN "sharingRatios" sr ON p."sharingRatioId" = sr."Id"
     LEFT JOIN districts d ON pu."districtId" = d."Id"
     LEFT JOIN blocks b ON pu."blockId" = b."Id"
     LEFT JOIN districts bd ON b."districtId" = bd."Id"
     WHERE ${baseFilter}
     GROUP BY pu."projectId", p."projectUniqueId", p."projectName",
              c."Id", c."name", pqpt."name", p."infrastructureType",
              p."hasActivePostSnaUc", p."hasActiveUcReconciliation",
              p."hasActiveTenderReconciliation", p."hasActiveQprDrops",
              p."hasActiveSparshBills",
              pfd."centralSupport", pfd."stateSupport", pfd."topupShare",
              pfd."totalProjectCost",
              pfd."totalCentralUcReceived", pfd."central_share_bill"
     ${havingClause}
     ORDER BY p."projectUniqueId" ASC
     LIMIT :limit OFFSET :offset`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const data = rows.map(row => {
    // Stored projectFinancialDetails already reflect drops made before migration, but
    // not drops approved since (redistributeProjectUnitCosts only updates the dropped
    // count). So, like the project detail API: infra/central projects with a dropped unit
    // use the live cost of their still-active units; otherwise the stored values.
    const useLiveCost =
      (row.infrastructureType === "infra" || row.infrastructureType === "central") &&
      Boolean(row.hasDroppedUnit);
    // Non-infra: stored totals minus drops approved since migration
    const storedFin = row.infrastructureType === "non-infra"
      ? applyNonInfraNewDrops(
          { totalProjectCost: row.totalProjectCost, centralSupport: row.centralSupport, stateSupport: row.stateSupport, topupShare: row.topupShare },
          { unitCost: row.unitCostMax, droppedTotal: row.sumDroppedUnit, legacyDropped: row.legacyDropped }
        )
      : row;
    const originalCs = D(useLiveCost ? row.liveCentralSupport : storedFin.centralSupport);
    const originalTotalCost = D(useLiveCost ? row.liveTotalCost : storedFin.totalProjectCost);
    const grandTotal = D(row.grandTotal);
    const nonDropped = D(row.total);

    // Never re-apply a drop-based ratio on top: these already cover only active units.
    const cs = originalCs;
    const totalCostLakh = originalTotalCost;
    const stateSupportLakh = useLiveCost ? D(row.liveStateSupport) : sub(totalCostLakh, cs);

    const snaUc = D(row.totalCentralUcReceived);
    // central_share_bill is the exact central-only portion of the billed
    // amount already tracked on the project — not an approximation via the
    // centralSupport/totalProjectCost ratio applied to the gross total.
    const sparshUc = rupeesToLakhs(row.central_share_bill);
    const totalUcLakh = add(snaUc, sparshUc);
    const notStarted = toNumber(row.notStarted);

    let maxDroppable;
    let sumWipNs;
    if (row.infrastructureType === "non-infra") {
      sumWipNs = row?.sumNoOfUnitsWorkInProgress + row?.sumNoOfUnitsNotStarted;

      // Non-infra: nUnits (original sanctioned count) vs. nonDropped (currently active).
      const nUnits = D(row.nUnits ?? 0);
      const actualDropped = D(row.sumDroppedUnit ?? 0);
      const nonDropped = sub(nUnits, actualDropped);

      if (gt(nUnits, 0) && gt(originalCs, 0)) {
        // FIX: originalCs (centralSupport) already corresponds to `nonDropped`
        // active units, not the full `nUnits` ever sanctioned — dividing by
        // nUnits understates the real per-unit rate. Divide by nonDropped.
        const perUnitCostLakh = div(originalCs, nonDropped);
        // Business rule: round (not ceil) totalUc / perUnitCost to get the
        // number of units already "covered" by UC received — those units
        // cannot be dropped.
        const unitsCoveredByUc = Math.round(toNumber(div(totalUcLakh, perUnitCostLakh)));
        maxDroppable = toNumber(max(0, sub(nonDropped, unitsCoveredByUc))) > sumWipNs ? sumWipNs : toNumber(max(0, sub(nonDropped, unitsCoveredByUc)));
      } else {
        maxDroppable = toNumber(nonDropped) > sumWipNs ? sumWipNs : toNumber(nonDropped) > sumWipNs;
      }
    } else if (gt(grandTotal, 0) && gt(originalCs, 0)) {
      sumWipNs = row?.wip + notStarted;
      // FIX: originalCs (centralSupport, infra) is the sum over only the
      // NON-DROPPED unit rows — dividing by grandTotal (which includes
      // dropped units) understates the real per-unit rate. Divide by
      // nonDropped (the active-unit count) instead.
      const perUnitCostLakh = div(originalCs, nonDropped);
      const unitsCoveredByUc = Math.round(toNumber(div(totalUcLakh, perUnitCostLakh)));
      maxDroppable = toNumber(max(0, sub(nonDropped, unitsCoveredByUc))) > sumWipNs ? sumWipNs : toNumber(max(0, sub(nonDropped, unitsCoveredByUc)));
    } else {
      maxDroppable = notStarted;
    }
    // Same formula as unit-attachments / get project: max(0, nUnits − Σ droppedUnit)
    // over non-deleted units (already enforced by baseFilter).
    const effectiveUnits = toNumber(max(0, sub(D(row.nUnits ?? 0), D(row.sumDroppedUnit ?? 0))));
    // Same numerators as the project detail API: stored values (non-infra: less new drops)
    const derivedShareValuesForUnit = buildDerivedShareValuesFromFinancials(
      {
        centralSupport: storedFin.centralSupport,
        stateSupport: storedFin.stateSupport,
        topupShare: row.topupShare,
      },
      effectiveUnits
    );

    return {
      projectId: row.projectId,
      projectCode: row.projectCode || "N/A",
      projectName: row.projectName || "N/A",
      pqProjectType: row.pqProjectType || null,
      infrastructureType: row.infrastructureType || null,
      unitSanctioned: row.nUnits != null ? Number(row.nUnits) : null,
      effectiveUnits,
      derivedShareValuesForUnit,
      sumNoOfUnitsCompleted: row.sumNoOfUnitsCompleted || 0,
      sumNoOfUnitsWorkInProgress: row.sumNoOfUnitsWorkInProgress || 0,
      sumNoOfUnitsNotStarted: row.sumNoOfUnitsNotStarted || 0,
      sumNoOfUnitsTobedropped: row.sumNoOfUnitsTobedropped || 0,
      sumUnitDropped: row.sumDroppedUnit || 0,
      cgoId: row.cgoId || null,
      cgo: row.cgoId
        ? { Id: row.cgoId, name: row.cgoName || null }
        : null,
      hasActivePostSnaUc: Boolean(row.hasActivePostSnaUc),
      hasActiveUcReconciliation: Boolean(row.hasActiveUcReconciliation),
      hasActiveTenderReconciliation: Boolean(row.hasActiveTenderReconciliation),
      hasActiveQprDrops: Boolean(row.hasActiveQprDrops),
      hasActiveSparshBills: Boolean(row.hasActiveSparshBills),
      districts: row.districts ? row.districts.split(",").filter(Boolean) : [],
      centralSupportLakh: toNumber(cs),
      stateSupportLakh: toNumber(stateSupportLakh),
      totalProjectCostLakh: toNumber(totalCostLakh),
      snaUcReceivedLakh: toNumber(snaUc),
      sparshUcLakh: toNumber(sparshUc),
      totalUcLakh: toNumber(totalUcLakh),
      grandTotal: toNumber(grandTotal),
      total: toNumber(nonDropped),
      dropped: row.dropped || 0,
      completed: row.completed || 0,
      wip: row.wip || 0,
      notStarted,
      geotagged: row.geotagged || 0,
      eligible: notStarted,
      maxDroppable,
      sharingRatio: formatProjectSharingRatio({ central_share: row.srCentral, state_share: row.srState }) ?? null,
    };
  });

  return {
    data,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages: Math.ceil(total / parsedLimit),
    },
  };
};

// Called by POST /api/internal/qpr/save-drop (FMS → PMS).
// FMS stores the drop reason in its own qprUnitDrops table; this PMS-side
// hook is reserved for any future PMS-level metadata. Currently a no-op.
const saveQprDrop = async (_unitIds, _reasonForDrop, _actorId) => true;

// Called by POST /api/internal/qpr/update-dropped-status after ministry
// approves or reverses a QPR drop. Syncs droppedUnitsNumber on the projects
// row and invalidates the project cache.
//
// projectFinancialDetails (totalProjectCost / centralSupport / stateSupport)
// are intentionally NOT updated here. getQprProjectStats computes the
// adjusted cost dynamically via dropRatio = nonDropped/grandTotal. Updating
// the DB too would cause double-reduction on every cache miss (the reduced
// DB value × dropRatio again).
const redistributeProjectUnitCosts = async (unitIds) => {
  if (!Array.isArray(unitIds) || unitIds.length === 0) return;

  const affectedUnits = await db.projectUnitDetails.findAll({
    where: {
      Id: { [db.Sequelize.Op.in]: unitIds },
      [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
    },
    attributes: ["projectId"],
    raw: true,
  });

  const projectIds = [...new Set(affectedUnits.map((u) => u.projectId))];
  if (projectIds.length === 0) return;

  const { invalidateProjectCaches } = require("../utils/cacheInvalidation");

  for (const projectId of projectIds) {
    // SUM(droppedUnit) works for both infra (each row = 1) and non-infra (single row = count)
    const droppedSum = await db.projectUnitDetails.sum("droppedUnit", {
      where: {
        projectId,
        [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
      },
    }) || 0;

    await db.projects.update(
      { droppedUnitsNumber: droppedSum },
      { where: { Id: projectId } }
    );

    await invalidateProjectCaches(projectId);
  }
};

module.exports = {
  getAllProjects,
  saveProjectSection,
  createProjectDocument,
  initProject,
  submitProject,
  approveOrRejectProject,
  sendForFinancialPlanning,
  saveFinancialPlanning,
  submitProjectBatch,
  getProjectList,
  getProjectListV2,
  getProjectDisplayStatusValues,
  getProjectDynamicFields,
  getIncompleteProjectsByStateId,
  getMilestoneList,
  assignOfficer,
  removeOfficers,
  removeFieldOfficerAssignmentsForProject,
  removeFieldOfficerAssignmentsForUnit,
  getAssignableUnitsForProject,
  getAssignedUnitsForUser,
  assignFieldOfficer,
  editFieldOfficer,
  getProjectAssignments,
  getAssignmentsForUser,
  PROJECT_UNIT_OFFICER_TYPES,
  PROJECT_UNIT_ASSIGN_FILTERS,
  getProjectById,
  getNonInfraLiveStatusCounts,
  getNonInfraCountsOnlyBuckets,
  getProjectUnitAttachmentUsersByUniqueId,
  searchProjectUnitAttachmentUsers,
  getUnitDetailsById,
  checkProjectsFilled,
  invalidateProjectCache,
  getProjectListByRole,
  getUnitsListByRole,
  markUnmarkForGeotagging,
  getMarkUnmarkActivity,
  getGeotaggingEligibleUnitsSummary,
  searchProjects,
  getUcShareSummariesByProjectId,
  getQprUnits,
  getQprProjectStats,
  saveQprDrop,
  redistributeProjectUnitCosts,
  updateProjectMajorInitiativeTypes,
};

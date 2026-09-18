"use strict";
const { QueryTypes } = require("sequelize");
const db = require("../models");

// Mirrors services/projectService.js's applyRoleBasedListingScope, extended
// with a CGO branch (relevant here since CGO is a first-class report filter).
const STATE_ROLES = ["State Agency", "State Officer", "Implementing Agency", "PMU State Agency", "PMU Implementing Agency"];
const DISTRICT_ROLES = ["District Officer", "Field Officer", "District Agency", "PMU District Agency"];
const CGO_ROLES = ["CGO( Central Government Organization)"];

const HELD_BILL_STATUSES = ["Pending State Approval", "Pending Ministry Approval", "Sent to Section", "Pending PAO Approval"];
const BILLED_BILL_STATUSES = ["Approved", "Closed", "PAO Approved"];

const DEFINITIONS = {
  physicalStatus: "Physical status is derived from unit counts: Completed when every sanctioned unit is completed or dropped, Drop when dropped units account for all sanctioned units, WIP when some units are completed or in progress, otherwise Not Started (NS).",
  unitCost: "Unit cost is the average per-unit cost (₹ lakh) across a project's units.",
  committedLiability: "Committed liability is the project's outstanding UC amount — central support sanctioned minus central UC received so far (₹ lakh).",
  geotagging: "Geotagged marks a project with at least one unit flagged as geotagged via the Nigrani app.",
  billStatus: "Bill status reflects SPARSH payment bills linked via the project's unique ID: Billed (PAO approved/closed), Held (pending anywhere in the approval chain), or None (no linked bills).",
  financialFilter: "The financial filter narrows rows to projects with a non-zero value for the selected metric (Mother Sanction allocated to the project's state, Committed Liability, or UC received).",
};

async function resolveActorScope(actorId) {
  if (!actorId) return {};
  const actor = await db.users.findByPk(actorId, {
    attributes: ["stateId", "districtId", "cgoId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });
  const roleName = actor?.role?.name;
  if (!roleName) return {};
  if (STATE_ROLES.includes(roleName) && actor.stateId) return { stateId: actor.stateId };
  if (DISTRICT_ROLES.includes(roleName) && actor.districtId) return { districtId: actor.districtId };
  if (CGO_ROLES.includes(roleName) && actor.cgoId) return { cgoId: actor.cgoId };
  return {};
}

const PHYSICAL_STATUS_SQL = `CASE
  WHEN COALESCE(p."droppedUnitsNumber",0) > 0 AND COALESCE(p."droppedUnitsNumber",0) >= COALESCE(p."nUnits", p."unitSanctioned", p."numberOfUnits", 0) THEN 'Drop'
  WHEN COALESCE(p."nUnits", p."unitSanctioned", p."numberOfUnits", 0) > 0 AND COALESCE(p."unitsCompleted",0) + COALESCE(p."droppedUnitsNumber",0) >= COALESCE(p."nUnits", p."unitSanctioned", p."numberOfUnits", 0) THEN 'Completed'
  WHEN COALESCE(p."unitsCompleted",0) > 0 OR COALESCE(p."workInProgressUnits",0) > 0 THEN 'WIP'
  ELSE 'NS'
END`;

const BILL_STATUS_SQL = `CASE
  WHEN EXISTS (SELECT 1 FROM pmjvkfms."fmsSparshBill" b WHERE b."projectId" = p."projectUniqueId" AND b."billStatus" IN (:billedStatuses)) THEN 'billed'
  WHEN EXISTS (SELECT 1 FROM pmjvkfms."fmsSparshBill" b WHERE b."projectId" = p."projectUniqueId" AND b."billStatus" IN (:heldStatuses)) THEN 'held'
  ELSE 'none'
END`;

const GEOTAGGED_SQL = `EXISTS (SELECT 1 FROM "projectUnitDetails" u WHERE u."projectId" = p."Id" AND (u."isDeleted" IS NULL OR u."isDeleted" = 0) AND u."isGeotagged" = 1)`;

const UNIT_COST_SQL = `(SELECT AVG(u."unitCost")::float8 FROM "projectUnitDetails" u WHERE u."projectId" = p."Id" AND (u."isDeleted" IS NULL OR u."isDeleted" = 0))`;

function buildWhere(filters, scope) {
  const clauses = [`(p."isDeleted" IS NULL OR p."isDeleted" = 0)`];
  const replacements = { billedStatuses: BILLED_BILL_STATUSES, heldStatuses: HELD_BILL_STATUSES };

  const stateId = scope.stateId || filters.stateId;
  const districtId = scope.districtId || filters.districtId;
  const cgoId = scope.cgoId || filters.cgoId;
  if (stateId) { clauses.push(`p."stateId" = :stateId`); replacements.stateId = stateId; }
  if (districtId) { clauses.push(`p."districtId" = :districtId`); replacements.districtId = districtId; }
  if (cgoId) { clauses.push(`p."cgoId" = :cgoId`); replacements.cgoId = cgoId; }

  if (filters.approvalYear) { clauses.push(`p."yearApproval" = :approvalYear`); replacements.approvalYear = filters.approvalYear; }

  if (filters.search) {
    clauses.push(`(p."projectName" ILIKE :search OR p."projectUniqueId" ILIKE :search)`);
    replacements.search = `%${filters.search}%`;
  }

  if (["Completed", "WIP", "Drop", "NS"].includes(filters.physicalStatus)) {
    clauses.push(`${PHYSICAL_STATUS_SQL} = :physicalStatus`);
    replacements.physicalStatus = filters.physicalStatus;
  }

  if (filters.geotagged === "true") clauses.push(GEOTAGGED_SQL);
  else if (filters.geotagged === "false") clauses.push(`NOT ${GEOTAGGED_SQL}`);

  if (["billed", "held", "none"].includes(filters.billStatus)) {
    clauses.push(`${BILL_STATUS_SQL} = :billStatusFilter`);
    replacements.billStatusFilter = filters.billStatus;
  }

  if (filters.ucStatus === "received") clauses.push(`COALESCE(f."totalCentralUcReceived",0) > 0`);
  else if (filters.ucStatus === "pending") clauses.push(`COALESCE(f."total_uc_pending",0) > 0`);
  else if (filters.ucStatus === "none") clauses.push(`COALESCE(f."totalCentralUcReceived",0) = 0 AND COALESCE(f."total_uc_pending",0) = 0`);

  if (filters.financialFilter === "committedLiability") {
    clauses.push(`COALESCE(f."total_uc_pending",0) > 0`);
  } else if (filters.financialFilter === "uc") {
    clauses.push(`(COALESCE(f."totalCentralUcReceived",0) > 0 OR COALESCE(f."totalStateUcReceived",0) > 0)`);
  } else if (filters.financialFilter === "motherSanction") {
    clauses.push(`EXISTS (SELECT 1 FROM "motherSanction" ms WHERE ms."stateId" = p."stateId" AND COALESCE(ms."amountAllocated",0) > 0 ${filters.sanctionYear ? `AND ms."financialYear" = :sanctionYear` : ""})`);
    if (filters.sanctionYear) replacements.sanctionYear = filters.sanctionYear;
  } else if (filters.sanctionYear) {
    // sanctionYear given without financialFilter=motherSanction still scopes to states with a sanction that year.
    clauses.push(`EXISTS (SELECT 1 FROM "motherSanction" ms WHERE ms."stateId" = p."stateId" AND ms."financialYear" = :sanctionYear)`);
    replacements.sanctionYear = filters.sanctionYear;
  }

  const minUnitCost = Number(filters.minUnitCost);
  if (Number.isFinite(minUnitCost)) { clauses.push(`${UNIT_COST_SQL} >= :minUnitCost`); replacements.minUnitCost = minUnitCost; }
  const maxUnitCost = Number(filters.maxUnitCost);
  if (Number.isFinite(maxUnitCost)) { clauses.push(`${UNIT_COST_SQL} <= :maxUnitCost`); replacements.maxUnitCost = maxUnitCost; }

  return { whereSql: clauses.join(" AND "), replacements };
}

const ROW_COLUMNS = [
  { key: "projectId", header: "Project ID" },
  { key: "projectName", header: "Project Name" },
  { key: "stateName", header: "State" },
  { key: "districtName", header: "District" },
  { key: "cgoName", header: "CGO" },
  { key: "approvalYear", header: "Year of Approval" },
  { key: "physicalStatus", header: "Physical Status" },
  { key: "unitCostLakhs", header: "Unit Cost (₹ lakh)" },
  { key: "totalProjectCostLakhs", header: "Total Project Cost (₹ lakh)" },
  { key: "centralSupportLakhs", header: "Central Support (₹ lakh)" },
  { key: "stateSupportLakhs", header: "State Support (₹ lakh)" },
  { key: "ucReceivedLakhs", header: "Central UC Received (₹ lakh)" },
  { key: "committedLiabilityLakhs", header: "Committed Liability (₹ lakh)" },
  { key: "heldAmountRupees", header: "Held Amount (₹)" },
  { key: "billedAmountRupees", header: "Billed Amount (₹)" },
  { key: "billStatus", header: "Bill Status" },
  { key: "isGeotagged", header: "Geotagged" },
];

const BRIEF_COLUMNS = [
  { key: "stateName", header: "State" },
  { key: "totalProjects", header: "Total Projects" },
  { key: "completedCount", header: "Completed" },
  { key: "wipCount", header: "WIP" },
  { key: "dropCount", header: "Dropped" },
  { key: "nsCount", header: "Not Started" },
  { key: "geotaggedCount", header: "Geotagged" },
  { key: "totalProjectCostLakhs", header: "Total Project Cost (₹ lakh)" },
  { key: "centralSupportLakhs", header: "Central Support (₹ lakh)" },
  { key: "ucReceivedLakhs", header: "Central UC Received (₹ lakh)" },
  { key: "committedLiabilityLakhs", header: "Committed Liability (₹ lakh)" },
  { key: "billedAmountRupees", header: "Billed Amount (₹)" },
  { key: "heldAmountRupees", header: "Held Amount (₹)" },
];

async function fetchRows(reportType, whereSql, replacements, page, limit) {
  if (reportType === "stateCgoBrief") {
    const sql = `
      SELECT st."name" AS "stateName",
        COUNT(*)::int AS "totalProjects",
        COUNT(*) FILTER (WHERE ${PHYSICAL_STATUS_SQL} = 'Completed')::int AS "completedCount",
        COUNT(*) FILTER (WHERE ${PHYSICAL_STATUS_SQL} = 'WIP')::int AS "wipCount",
        COUNT(*) FILTER (WHERE ${PHYSICAL_STATUS_SQL} = 'Drop')::int AS "dropCount",
        COUNT(*) FILTER (WHERE ${PHYSICAL_STATUS_SQL} = 'NS')::int AS "nsCount",
        COUNT(*) FILTER (WHERE ${GEOTAGGED_SQL})::int AS "geotaggedCount",
        SUM(COALESCE(f."totalProjectCost",0))::float8 AS "totalProjectCostLakhs",
        SUM(COALESCE(f."centralSupport",0))::float8 AS "centralSupportLakhs",
        SUM(COALESCE(f."totalCentralUcReceived",0))::float8 AS "ucReceivedLakhs",
        SUM(COALESCE(f."total_uc_pending",0))::float8 AS "committedLiabilityLakhs",
        SUM(COALESCE(f."total_billed_amount_rupees",0))::float8 AS "billedAmountRupees",
        SUM(COALESCE(f."held_amount_rupees",0))::float8 AS "heldAmountRupees"
      FROM "projects" p
      LEFT JOIN "projectFinancialDetails" f ON f."projectId" = p."Id"
      LEFT JOIN "states" st ON st."Id" = p."stateId"
      WHERE ${whereSql}
      GROUP BY st."name"
      ORDER BY st."name" NULLS LAST
      ${limit != null ? "LIMIT :limit OFFSET :offset" : ""}
    `;
    return db.sequelize.query(sql, { replacements: { ...replacements, limit, offset: limit != null ? (page - 1) * limit : undefined }, type: QueryTypes.SELECT });
  }

  const sql = `
    SELECT p."projectUniqueId" AS "projectId", p."projectName" AS "projectName",
      st."name" AS "stateName", d."name" AS "districtName", c."name" AS "cgoName",
      fy."value" AS "approvalYear",
      ${PHYSICAL_STATUS_SQL} AS "physicalStatus",
      ${UNIT_COST_SQL} AS "unitCostLakhs",
      f."totalProjectCost"::float8 AS "totalProjectCostLakhs",
      f."centralSupport"::float8 AS "centralSupportLakhs",
      f."stateSupport"::float8 AS "stateSupportLakhs",
      f."totalCentralUcReceived"::float8 AS "ucReceivedLakhs",
      f."total_uc_pending"::float8 AS "committedLiabilityLakhs",
      f."held_amount_rupees"::float8 AS "heldAmountRupees",
      f."total_billed_amount_rupees"::float8 AS "billedAmountRupees",
      ${BILL_STATUS_SQL} AS "billStatus",
      ${GEOTAGGED_SQL} AS "isGeotagged"
    FROM "projects" p
    LEFT JOIN "projectFinancialDetails" f ON f."projectId" = p."Id"
    LEFT JOIN "states" st ON st."Id" = p."stateId"
    LEFT JOIN "districts" d ON d."Id" = p."districtId"
    LEFT JOIN "cgos" c ON c."Id" = p."cgoId"
    LEFT JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
    WHERE ${whereSql}
    ORDER BY p."projectName" NULLS LAST
    ${limit != null ? "LIMIT :limit OFFSET :offset" : ""}
  `;
  return db.sequelize.query(sql, { replacements: { ...replacements, limit, offset: limit != null ? (page - 1) * limit : undefined }, type: QueryTypes.SELECT });
}

async function countRows(reportType, whereSql, replacements) {
  const sql = reportType === "stateCgoBrief"
    ? `SELECT COUNT(DISTINCT st."Id")::int AS "count" FROM "projects" p
       LEFT JOIN "projectFinancialDetails" f ON f."projectId" = p."Id"
       LEFT JOIN "states" st ON st."Id" = p."stateId" WHERE ${whereSql}`
    : `SELECT COUNT(*)::int AS "count" FROM "projects" p
       LEFT JOIN "projectFinancialDetails" f ON f."projectId" = p."Id" WHERE ${whereSql}`;
  const [row] = await db.sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  return row?.count || 0;
}

async function fetchMotherSanctions(filters, scope) {
  const clauses = [];
  const replacements = {};
  const stateId = scope.stateId || filters.stateId;
  if (stateId) { clauses.push(`ms."stateId" = :stateId`); replacements.stateId = stateId; }
  if (filters.sanctionYear) { clauses.push(`ms."financialYear" = :sanctionYear`); replacements.sanctionYear = filters.sanctionYear; }
  const whereSql = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const sql = `
    SELECT st."name" AS "stateName", fy."value" AS "financialYear", ms."sanctionNumber" AS "sanctionNumber",
      ms."amountAllocated"::float8 AS "amountAllocatedLakhs", ms."amountRemaining"::float8 AS "amountRemainingLakhs",
      ms."releaseDate" AS "releaseDate"
    FROM "motherSanction" ms
    LEFT JOIN "states" st ON st."Id" = ms."stateId"
    LEFT JOIN "financialYears" fy ON fy."Id" = ms."financialYear"
    ${whereSql}
    ORDER BY st."name" NULLS LAST, fy."value" DESC
    LIMIT 500
  `;
  return db.sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
}

const CSV_EXPORT_ROW_CAP = 20000;

async function getReport(actorId, rawFilters, page = 1, limit = 50, exportCsv = false) {
  const reportType = rawFilters.reportType === "stateCgoBrief" ? "stateCgoBrief" : "physicalFinancial";
  const scope = await resolveActorScope(actorId);
  const { whereSql, replacements } = buildWhere(rawFilters, scope);

  if (exportCsv) {
    const rows = await fetchRows(reportType, whereSql, replacements, 1, CSV_EXPORT_ROW_CAP);
    return { rows, columns: reportType === "stateCgoBrief" ? BRIEF_COLUMNS : ROW_COLUMNS };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const [rows, total, motherSanctions] = await Promise.all([
    fetchRows(reportType, whereSql, replacements, safePage, safeLimit),
    countRows(reportType, whereSql, replacements),
    fetchMotherSanctions(rawFilters, scope),
  ]);

  return {
    rows,
    motherSanctions,
    totalProjects: total,
    total,
    page: safePage,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    generatedAt: new Date().toISOString(),
    definitions: DEFINITIONS,
  };
}

module.exports = { getReport };

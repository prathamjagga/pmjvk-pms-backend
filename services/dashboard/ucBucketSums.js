"use strict";

const db = require("../../models");
const { Op } = db.Sequelize;
const { D, toNumber, add } = require("../../utils/decimalMath");
const {
  hasFilterValue,
  parseProjectCostFilter,
  parseTruthyQueryFlag,
  buildAllUnitsMeetMinUnitCostSql,
  buildPmjvkFocusAreaCondition,
  resolveExpandedSectorIds,
  getCpoAssignedProjectIds,
  shouldExcludeUtProjects,
  shouldExcludeToBeDroppedUnits,
  buildExcludeUtProjectsSql,
} = require("./filterUtils");

const resolveYearApprovalIds = async (filters = {}) => {
  if (hasFilterValue(filters.year) && String(filters.year).trim() !== "All") {
    const year = String(filters.year).trim();
    const fy = await db.financialYears.findOne({
      where: {
        [Op.or]: [{ startYear: parseInt(year, 10) || 0 }, { value: year }],
      },
      attributes: ["Id"],
    });
    return fy ? [fy.Id] : [year];
  }

  let fromIds = null;
  let upToIds = null;
  if (hasFilterValue(filters.yearFrom)) {
    const rows = await db.financialYears.findAll({
      where: { value: { [Op.gte]: String(filters.yearFrom).trim() } },
      attributes: ["Id"],
    });
    fromIds = rows.map((row) => row.Id);
  }
  if (hasFilterValue(filters.yearUpTo)) {
    const rows = await db.financialYears.findAll({
      where: { value: { [Op.lte]: String(filters.yearUpTo).trim() } },
      attributes: ["Id"],
    });
    upToIds = rows.map((row) => row.Id);
  }
  if (fromIds && upToIds) {
    const upTo = new Set(upToIds);
    return fromIds.filter((id) => upTo.has(id));
  }
  return fromIds || upToIds;
};

/**
 * Extra project predicates matching the non-Nigrani dashboard filters
 * (state, district, block, sector, year, cost, organization, and the
 * state-scoped CGO skip). Empty when nothing narrows the approved-project set.
 */
const buildPmjvkUcProjectScope = async (filters = {}, options = {}) => {
  const { excludeCgoProjects = false, cpoProjectIds } = options;
  const conditions = [];
  const replacements = {};
  let financialJoin = "";

  if (filters.isCPO === true) {
    const assignedProjectIds = Array.isArray(filters.cpoProjectIds)
      ? filters.cpoProjectIds
      : Array.isArray(cpoProjectIds)
        ? cpoProjectIds
        : await getCpoAssignedProjectIds();
    if (assignedProjectIds.length) {
      conditions.push(`p."Id" IN (:cpoProjectIds)`);
      replacements.cpoProjectIds = assignedProjectIds;
    } else {
      conditions.push("FALSE");
    }
  }

  if (hasFilterValue(filters.stateId)) {
    conditions.push(`p."stateId" = :stateId`);
    replacements.stateId = String(filters.stateId).trim();
  }
  if (hasFilterValue(filters.districtId)) {
    conditions.push(`p."districtId" = :districtId`);
    replacements.districtId = String(filters.districtId).trim();
  }
  if (hasFilterValue(filters.blockId)) {
    conditions.push(`p."blockId" = :blockId`);
    replacements.blockId = String(filters.blockId).trim();
  }

  const focusAreaCondition = buildPmjvkFocusAreaCondition("p", filters.focusPrograms);
  if (focusAreaCondition) conditions.push(focusAreaCondition);

  if (hasFilterValue(filters.sectorId)) {
    const sectorIds = await resolveExpandedSectorIds(filters.sectorId);
    if (sectorIds?.length) {
      conditions.push(`p."sectorId" IN (:sectorIds)`);
      replacements.sectorIds = sectorIds;
    }
  }

  const yearApprovalIds = await resolveYearApprovalIds(filters);
  if (yearApprovalIds) {
    if (yearApprovalIds.length === 0) {
      conditions.push("FALSE");
    } else {
      conditions.push(`p."yearApproval" IN (:yearApprovalIds)`);
      replacements.yearApprovalIds = yearApprovalIds;
    }
  }

  const minCost = parseProjectCostFilter(filters.minCost);
  const maxCost = parseProjectCostFilter(filters.maxCost);
  const minUnitCost = parseProjectCostFilter(filters.minUnitCost);
  if (minCost !== null || maxCost !== null) {
    financialJoin = `JOIN public."projectFinancialDetails" fd ON fd."projectId" = p."Id"`;
    if (minCost !== null) {
      conditions.push(`CAST(fd."totalProjectCost" AS NUMERIC) >= :minCost`);
      replacements.minCost = minCost;
    }
    if (maxCost !== null) {
      conditions.push(`CAST(fd."totalProjectCost" AS NUMERIC) <= :maxCost`);
      replacements.maxCost = maxCost;
    }
  }
  if (minUnitCost !== null) {
    conditions.push(buildAllUnitsMeetMinUnitCostSql(`p."Id"`, minUnitCost));
  }

  if (shouldExcludeUtProjects(filters)) {
    conditions.push(buildExcludeUtProjectsSql(`p."stateId"`));
  }

  // excludeToBeDroppedUnits: like the base stats, a project whose every live unit is
  // to be dropped leaves the set (UC money is per project, so partial projects stay).
  if (shouldExcludeToBeDroppedUnits(filters)) {
    conditions.push(`NOT (
      EXISTS (
        SELECT 1 FROM public."projectUnitDetails" u_tbd
        WHERE u_tbd."projectId" = p."Id"
          AND (u_tbd."isDeleted" IS NULL OR u_tbd."isDeleted" = '0')
          AND COALESCE(u_tbd."noOfUnitsTobedropped", 0) > 0
      )
      AND NOT EXISTS (
        SELECT 1 FROM public."projectUnitDetails" u_live
        WHERE u_live."projectId" = p."Id"
          AND (u_live."isDeleted" IS NULL OR u_live."isDeleted" = '0')
          AND COALESCE(u_live."droppedUnit", 0) <= 0
          AND COALESCE(u_live."noOfUnitsTobedropped", 0) <= 0
      )
    )`);
  }

  if (parseTruthyQueryFlag(filters.excludeCgoProjects)) {
    conditions.push(`p."cgoId" IS NULL`);
  }

  if (hasFilterValue(filters.organization)) {
    conditions.push(`EXISTS (
      SELECT 1 FROM public."projectUnitDetails" u
      WHERE u."projectId" = p."Id"
        AND (u."isDeleted" IS NULL OR u."isDeleted" = '0')
        AND u.organization = :organization
    )`);
    replacements.organization = String(filters.organization).trim();
  }

  if (excludeCgoProjects) {
    // Keep projects whose MAX(unit organization) is null or 'state'. Written as an
    // uncorrelated NOT IN (computed once) rather than a per-project correlated MAX:
    // the correlated form made Postgres estimate 1 matching project and re-scan the
    // joined UC tables once per project (West Bengal: ~50s per query, vs <1.5s).
    const stateScopeSql = hasFilterValue(filters.stateId)
      ? `AND u."projectId" IN (SELECT sp."Id" FROM public.projects sp WHERE sp."stateId" = :stateId)`
      : "";
    conditions.push(`p."Id" NOT IN (
      SELECT u."projectId"
      FROM public."projectUnitDetails" u
      WHERE u."projectId" IS NOT NULL
        AND (u."isDeleted" IS NULL OR u."isDeleted" = '0')
        ${stateScopeSql}
      GROUP BY u."projectId"
      HAVING MAX(u.organization) NOT IN ('state', 'State', 'STATE')
    )`);
  }

  return {
    financialJoin,
    whereSql: conditions.length ? `AND ${conditions.join("\n      AND ")}` : "",
    replacements,
    hasNarrowingFilters: conditions.length > 0,
  };
};

/**
 * Post-SNA UC rows for the given statuses, materialized before joining projects.
 * Joined directly, Postgres underestimates the scoped project count (often as 1)
 * and re-scans this ~19k-row table once per project — ~50s for West Bengal.
 * The slice is small, so materializing it keeps every state well under a second.
 */
const postSnaCte = (statusList) => `
    WITH sna AS MATERIALIZED (
      SELECT pmjvk_uc_legacy_id,
             COALESCE(NULLIF(TRIM(new_uc_received), '')::numeric, 0) AS amt
      FROM public.msdp_submited_uc_certificate_post_sna
      WHERE status IN (${statusList})
        AND COALESCE(is_deleted, 0) = 0
    )`;

const selectAmount = async (sql, replacements) => {
  const [row] = await db.sequelize.query(sql, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });
  return D(row?.amt || 0);
};

/**
 * Approved UC, UC under evaluation, and UC in draft.
 * Amounts are the raw sums from the certificate tables (no /100, no rounding).
 * Project filters apply on every leg that joins projects. The pre-SNA under-evaluation
 * leg has no project in the unfiltered query, so that join is added only when a
 * dashboard filter actually narrows the project set.
 */
const getPmjvkUcBucketSums = async (filters = {}, options = {}) => {
  const [approved, underEvalSna, underEvalPreSna, draft] = await runPmjvkUcBucketQueries(filters, options);
  return {
    totalUcApproved: toNumber(approved),
    totalUcUnderEvaluation: toNumber(add(underEvalSna, underEvalPreSna)),
    totalUcInDraft: toNumber(draft),
  };
};

/**
 * Same three buckets as getPmjvkUcBucketSums, per project:
 * Map<projectId, { approved, underEval, draft }> (Decimals). Pre-SNA under-evaluation
 * rows without a project can't be attributed and are left out.
 */
const getPmjvkUcBucketSumsByProject = async (filters = {}, options = {}) => {
  const legs = await runPmjvkUcBucketQueries(filters, options, { byProject: true });
  const byProject = new Map();
  const entry = (id) => {
    if (!byProject.has(id)) byProject.set(id, { approved: D(0), underEval: D(0), draft: D(0) });
    return byProject.get(id);
  };
  const [approvedRows, underEvalSnaRows, underEvalPreSnaRows, draftRows] = legs;
  for (const r of approvedRows) entry(r.project_id).approved = add(entry(r.project_id).approved, r.amt || 0);
  for (const r of [...underEvalSnaRows, ...underEvalPreSnaRows]) {
    entry(r.project_id).underEval = add(entry(r.project_id).underEval, r.amt || 0);
  }
  for (const r of draftRows) entry(r.project_id).draft = add(entry(r.project_id).draft, r.amt || 0);
  return byProject;
};

const runPmjvkUcBucketQueries = async (filters = {}, options = {}, { byProject = false } = {}) => {
  const scope = await buildPmjvkUcProjectScope(filters, options);
  const { financialJoin, whereSql, replacements } = scope;
  const projectCol = byProject ? `p."Id" AS project_id,` : "";
  const groupBy = byProject ? `GROUP BY p."Id"` : "";
  // Per-project rows need the project join even when no filter narrows the set
  const joinPreSnaProject = scope.hasNarrowingFilters || byProject;

  const approvedSql = `
    SELECT ${projectCol} COALESCE(SUM(COALESCE(cert.total_uc_received, 0)), 0) AS amt
    FROM public.msdp_uc_certificate cert
    JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
    JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
    ${financialJoin}
    WHERE COALESCE(cert.is_deleted, 0) = 0
      AND COALESCE(p."isDeleted", 0) = 0
      ${whereSql}
    ${groupBy}`;

  const underEvalSnaSql = `
    ${postSnaCte("2")}
    SELECT ${projectCol} COALESCE(SUM(sna.amt), 0) AS amt
    FROM sna
    JOIN public.projects p ON p."legacyId" = sna.pmjvk_uc_legacy_id
    JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
    ${financialJoin}
    WHERE COALESCE(p."isDeleted", 0) = 0
      ${whereSql}
    ${groupBy}`;

  const preSnaProjectSql = joinPreSnaProject
    ? `
    JOIN public.msdp_uc_certificate cert ON cert.id::text = pre_sna.uc_certificate_id::text
    JOIN public.projects p ON p."legacyId" = cert.pmjvk_uc_legacy_id
    JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
    ${financialJoin}`
    : "";
  const preSnaFilterSql = joinPreSnaProject
    ? `AND COALESCE(p."isDeleted", 0) = 0
      ${whereSql}`
    : "";

  const underEvalPreSnaSql = `
    SELECT ${projectCol} COALESCE(SUM(COALESCE(NULLIF(TRIM(pre_sna.new_uc_received), '')::numeric, 0)), 0) AS amt
    FROM public.msdp_submited_uc_certificate pre_sna
    JOIN public.users u ON u."Id" = pre_sna.created_by
    ${preSnaProjectSql}
    WHERE pre_sna.status = 2
      AND COALESCE(pre_sna.is_deleted, 0) = 0
      ${preSnaFilterSql}
    ${groupBy}`;

  const draftSql = `
    ${postSnaCte("-1, 5")}
    SELECT ${projectCol} COALESCE(SUM(sna.amt), 0) AS amt
    FROM sna
    JOIN public.projects p ON p."legacyId" = sna.pmjvk_uc_legacy_id
    JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
    ${financialJoin}
    WHERE COALESCE(p."isDeleted", 0) = 0
      ${whereSql}
    ${groupBy}`;

  const run = byProject
    ? (sql) => db.sequelize.query(sql, { replacements, type: db.Sequelize.QueryTypes.SELECT })
    : (sql) => selectAmount(sql, replacements);
  return Promise.all([approvedSql, underEvalSnaSql, underEvalPreSnaSql, draftSql].map(run));
};

/**
 * "In Draft" UC grouped by the project's approval year — same rows and filters as the
 * draft leg of getPmjvkUcBucketSums, so the year amounts add up to totalUcInDraft.
 * Amounts are raw sums (Lakhs), like getPmjvkUcBucketSums.
 */
const getPmjvkUcDraftYearwise = async (filters = {}, options = {}) => {
  const { financialJoin, whereSql, replacements } = await buildPmjvkUcProjectScope(filters, options);
  return db.sequelize.query(
    `${postSnaCte("-1, 5")}
     SELECT COALESCE(fy.value, 'Unknown') AS year,
       COALESCE(SUM(sna.amt), 0) AS amt
     FROM sna
     JOIN public.projects p ON p."legacyId" = sna.pmjvk_uc_legacy_id
     JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
     LEFT JOIN public."financialYears" fy ON fy."Id" = p."yearApproval"
     ${financialJoin}
     WHERE COALESCE(p."isDeleted", 0) = 0
       ${whereSql}
     GROUP BY COALESCE(fy.value, 'Unknown')`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );
};

/**
 * PMS project Id for a SPARSH bill row aliased "s" in "pfmsData". Some bills were
 * mapped in FMS (fmsSparshBill) with the project ID in another case, e.g.
 * "tnhl20220119" for TNHL20220119, so pfmsData.projectId stayed NULL. Falls back to
 * that FMS mapping (case-insensitive) when it points to exactly one project.
 *
 * Needs PFMS_RESOLVED_JOIN_SQL right after `FROM public."pfmsData" s`. The mapping is
 * built once per query as one grouped join; as a correlated subquery it ran per
 * pfmsData row, each a full scan of projects (no index can serve UPPER(...) = UPPER(...)),
 * which made the state dashboard summary take minutes on production.
 */
const PFMS_RESOLVED_JOIN_SQL = `LEFT JOIN (
    SELECT fb."uniqueTxnId" AS unique_txn_id, MIN(rp."Id") AS project_id
    FROM pmjvkfms."fmsSparshBill" fb
    JOIN public.projects rp ON UPPER(rp."projectUniqueId") = UPPER(fb."projectId")
    GROUP BY fb."uniqueTxnId"
    HAVING COUNT(DISTINCT rp."Id") = 1
  ) pfms_fms ON s."projectId" IS NULL AND pfms_fms.unique_txn_id = s.unique_txn_id`;

const PFMS_RESOLVED_PROJECT_ID_SQL = `COALESCE(s."projectId", pfms_fms.project_id)`;

/**
 * Pending Works inputs per project approval year, from the same sources as the
 * summary cards: UC Approved = msdp_uc_certificate.total_uc_received (Lakhs, as in
 * getPmjvkUcBucketSums) and Bill = approved pmjvk_bills + SPARSH pfmsData bills
 * (raw rupees, as in getCentralBilledAmount). SPARSH bills with no project have no
 * year, so they are only in the card total, not in any year row.
 */
const getPmjvkPendingWorksYearwiseInputs = async (filters = {}, options = {}) => {
  const { financialJoin, whereSql, replacements } = await buildPmjvkUcProjectScope(filters, options);
  return db.sequelize.query(
    `WITH scoped AS MATERIALIZED (
       SELECT p."Id", p."legacyId", COALESCE(fy.value, 'Unknown') AS year
       FROM public.projects p
       JOIN public."refStatuses" rs ON rs."Id" = p."refStatusId" AND rs.name = 'APPROVED'
       LEFT JOIN public."financialYears" fy ON fy."Id" = p."yearApproval"
       ${financialJoin}
       WHERE COALESCE(p."isDeleted", 0) = 0
         ${whereSql}
     ),
     uc AS (
       SELECT cert.pmjvk_uc_legacy_id AS legacy_id, SUM(COALESCE(cert.total_uc_received, 0)) AS lakh
       FROM public.msdp_uc_certificate cert
       WHERE COALESCE(cert.is_deleted, 0) = 0
       GROUP BY cert.pmjvk_uc_legacy_id
     ),
     bills AS (
       SELECT project_id, SUM(amt) AS rupees
       FROM (
         SELECT b.project_id, COALESCE(b.bill_central_share, 0) AS amt
         FROM public.pmjvk_bills b
         WHERE b.status::text = '3'
         UNION ALL
         SELECT ${PFMS_RESOLVED_PROJECT_ID_SQL}, COALESCE(s.center_share_bill, 0)
         FROM public."pfmsData" s
         ${PFMS_RESOLVED_JOIN_SQL}
         WHERE s.status::text = '3'
           AND COALESCE(s.old_approved_status::text, '') <> '3'
       ) x
       WHERE project_id IS NOT NULL
       GROUP BY project_id
     )
     SELECT s.year,
            COALESCE(SUM(uc.lakh), 0) AS uc_lakh,
            COALESCE(SUM(bills.rupees), 0) AS bill_rupees
     FROM scoped s
     LEFT JOIN uc ON uc.legacy_id = s."legacyId"
     LEFT JOIN bills ON bills.project_id = s."Id"
     GROUP BY s.year`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );
};

module.exports = {
  PFMS_RESOLVED_JOIN_SQL,
  PFMS_RESOLVED_PROJECT_ID_SQL,
  getPmjvkUcBucketSums,
  getPmjvkUcBucketSumsByProject,
  getPmjvkPendingWorksYearwiseInputs,
  getPmjvkUcDraftYearwise,
  buildPmjvkUcProjectScope,
};

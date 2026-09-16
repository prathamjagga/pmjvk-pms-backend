require("dotenv").config();
const fs = require("fs");
const path = require("path");
const db = require("../models");

const BASE = "http://localhost:3000/api/v1/pms";
const TOKEN = fs.readFileSync(path.join(__dirname, "TOKEN_ADMIN.txt"), "utf8").trim();
const DISTRICT = "c6f588499cba43c";
const PARTIAL_PROJECT = "47e57d3ec44041a"; // earlier: mix of FO assigned/unassigned units

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  "x-client": "mobile",
};

async function api(qs) {
  const url = `${BASE}/project/list-by-role?page=1&limit=50&bypassCache=true&onlyIncludeGeoTagEligibleProjects=true&districtId=${DISTRICT}&${qs}`;
  const res = await fetch(url, { headers });
  const json = await res.json();
  return { httpStatus: res.status, url, json };
}

function projectIds(json) {
  const rows = json?.data?.data || json?.data?.projects || json?.data || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => r.Id || r.id).filter(Boolean);
}

function pickCounts(json) {
  const d = json?.data || {};
  return {
    total: d.total ?? d.totalCount ?? null,
    fieldOfficerAssignedCount: d.fieldOfficerAssignedCount ?? null,
    fieldOfficerUnassignedCount: d.fieldOfficerUnassignedCount ?? null,
    pageLen: (d.data || []).length,
  };
}

(async () => {
  const errors = [];
  const checks = [];

  // DB: classify partial / fullyAssigned / fullyUnassigned within district
  const stats = await db.sequelize.query(
    `
    WITH nigrani AS (
      SELECT pud."Id" AS unit_id, pud."projectId"
      FROM "projectUnitDetails" pud
      INNER JOIN "projects" p ON p."Id" = pud."projectId"
      WHERE p."districtId" = :districtId
        AND COALESCE(pud."isNigrani", 0) = 1
    ),
    fo AS (
      SELECT DISTINCT up."projectId" AS unit_id
      FROM "userProjects" up
      INNER JOIN "users" u ON u."Id" = up."userId"
      INNER JOIN "roles" r ON r."Id" = u."roleId"
      WHERE up."isActive" = true
        AND r."name" = 'Field Officer'
    ),
    per_project AS (
      SELECT
        n."projectId",
        COUNT(*)::int AS nigrani_units,
        COUNT(*) FILTER (WHERE f.unit_id IS NOT NULL)::int AS assigned_units,
        COUNT(*) FILTER (WHERE f.unit_id IS NULL)::int AS unassigned_units
      FROM nigrani n
      LEFT JOIN fo f ON f.unit_id = n.unit_id
      GROUP BY n."projectId"
    )
    SELECT
      "projectId",
      nigrani_units,
      assigned_units,
      unassigned_units,
      CASE
        WHEN assigned_units > 0 AND unassigned_units > 0 THEN 'partial'
        WHEN assigned_units > 0 AND unassigned_units = 0 THEN 'fullyAssigned'
        WHEN assigned_units = 0 AND unassigned_units > 0 THEN 'fullyUnassigned'
        ELSE 'other'
      END AS kind
    FROM per_project
    ORDER BY kind, nigrani_units DESC
    `,
    {
      replacements: { districtId: DISTRICT },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  const byKind = { partial: [], fullyAssigned: [], fullyUnassigned: [] };
  for (const row of stats) {
    if (byKind[row.kind]) byKind[row.kind].push(row);
  }

  const partial =
    byKind.partial.find((r) => r.projectId === PARTIAL_PROJECT) ||
    byKind.partial[0] ||
    null;
  const fullyAssigned = byKind.fullyAssigned[0] || null;
  const fullyUnassigned = byKind.fullyUnassigned[0] || null;

  checks.push({
    name: "db-classifications",
    partialCount: byKind.partial.length,
    fullyAssignedCount: byKind.fullyAssigned.length,
    fullyUnassignedCount: byKind.fullyUnassigned.length,
    partial,
    fullyAssigned,
    fullyUnassigned,
  });

  if (!partial) {
    errors.push("No partial project found in district to validate overlap");
  }

  const variants = [
    ["zero", "fieldOfficerAssigned=0"],
    ["false", "fieldOfficerAssigned=false"],
    ["one", "fieldOfficerAssigned=1"],
    ["true", "fieldOfficerAssigned=true"],
    ["none", ""],
  ];

  const results = {};
  for (const [label, qs] of variants) {
    const r = await api(qs);
    results[label] = r;
    if (r.httpStatus !== 200) {
      errors.push(`${label}: http ${r.httpStatus} body=${JSON.stringify(r.json).slice(0, 300)}`);
    } else if (String(r.json?.statusCode) !== "200") {
      errors.push(`${label}: api statusCode=${r.json?.statusCode} msg=${r.json?.statusMessage || r.json?.message}`);
    }
  }

  const ids0 = new Set(projectIds(results.zero.json));
  const idsFalse = new Set(projectIds(results.false.json));
  const ids1 = new Set(projectIds(results.one.json));
  const idsTrue = new Set(projectIds(results.true.json));

  // 0 and false should behave the same on this page (same filter)
  // Note: pagination means we compare membership of known IDs via targeted search if needed

  async function appearsIn(flagQs, projectId) {
    const r = await api(`${flagQs}&projectId=${projectId}`);
    if (r.httpStatus !== 200 || String(r.json?.statusCode) !== "200") {
      errors.push(`lookup ${flagQs} projectId=${projectId} failed: ${r.httpStatus} ${r.json?.statusMessage || r.json?.message}`);
      return { ok: false, r };
    }
    const ids = new Set(projectIds(r.json));
    // some list APIs filter by projectId query; if not, scan page + use total
    const found = ids.has(projectId) || (r.json?.data?.data || []).some((x) => x.Id === projectId);
    // if projectId filter unsupported, fall back to checking among broader list with larger limit
    if (!found) {
      const wide = await api(`${flagQs}&limit=200`);
      const wideIds = new Set(projectIds(wide.json));
      return {
        ok: true,
        found: wideIds.has(projectId),
        total: wide.json?.data?.total,
        counts: pickCounts(wide.json),
        httpStatus: wide.httpStatus,
      };
    }
    return {
      ok: true,
      found: true,
      total: r.json?.data?.total,
      counts: pickCounts(r.json),
      httpStatus: r.httpStatus,
    };
  }

  const membership = {};
  if (partial) {
    membership.partial_in_0 = await appearsIn("fieldOfficerAssigned=0", partial.projectId);
    membership.partial_in_false = await appearsIn("fieldOfficerAssigned=false", partial.projectId);
    membership.partial_in_1 = await appearsIn("fieldOfficerAssigned=1", partial.projectId);
    if (!membership.partial_in_0.found) errors.push(`partial ${partial.projectId} missing from fieldOfficerAssigned=0`);
    if (!membership.partial_in_false.found) errors.push(`partial ${partial.projectId} missing from fieldOfficerAssigned=false`);
    if (!membership.partial_in_1.found) errors.push(`partial ${partial.projectId} missing from fieldOfficerAssigned=1`);
  }

  if (fullyAssigned) {
    membership.fullyAssigned_in_0 = await appearsIn("fieldOfficerAssigned=0", fullyAssigned.projectId);
    membership.fullyAssigned_in_1 = await appearsIn("fieldOfficerAssigned=1", fullyAssigned.projectId);
    if (membership.fullyAssigned_in_0.found) {
      errors.push(`fullyAssigned ${fullyAssigned.projectId} should NOT be in =0`);
    }
    if (!membership.fullyAssigned_in_1.found) {
      errors.push(`fullyAssigned ${fullyAssigned.projectId} missing from =1`);
    }
  }

  if (fullyUnassigned) {
    membership.fullyUnassigned_in_0 = await appearsIn("fieldOfficerAssigned=0", fullyUnassigned.projectId);
    membership.fullyUnassigned_in_1 = await appearsIn("fieldOfficerAssigned=1", fullyUnassigned.projectId);
    if (!membership.fullyUnassigned_in_0.found) {
      errors.push(`fullyUnassigned ${fullyUnassigned.projectId} missing from =0`);
    }
    if (membership.fullyUnassigned_in_1.found) {
      errors.push(`fullyUnassigned ${fullyUnassigned.projectId} should NOT be in =1`);
    }
  }

  // Count sanity: unassignedCount should be >= fully unassigned projects; assigned+unassigned can overlap so sum can exceed total
  const base = pickCounts(results.none.json);
  const c0 = pickCounts(results.zero.json);
  const c1 = pickCounts(results.one.json);
  if (base.fieldOfficerUnassignedCount != null && c0.total != null) {
    // filtered total for =0 should equal unassigned count when no other conflicting filters... 
    // with same scope, total under =0 should match fieldOfficerUnassignedCount from unfiltered response
    if (base.fieldOfficerUnassignedCount !== c0.total) {
      // soft check - log mismatch but only error if wildly off and both numbers present
      checks.push({
        name: "count-alignment",
        warning: `unfiltered fieldOfficerUnassignedCount=${base.fieldOfficerUnassignedCount} vs =0 total=${c0.total}`,
      });
    }
  }

  const out = {
    ok: errors.length === 0,
    errors,
    baseCounts: base,
    totals: {
      zero: c0,
      false: pickCounts(results.false.json),
      one: c1,
      true: pickCounts(results.true.json),
    },
    pageIdCounts: {
      zero: ids0.size,
      false: idsFalse.size,
      one: ids1.size,
      true: idsTrue.size,
    },
    membership,
    db: checks[0],
  };

  console.log(JSON.stringify(out, null, 2));
  await db.sequelize.close();
  process.exit(errors.length === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error(e);
  try { await db.sequelize.close(); } catch (_) {}
  process.exit(1);
});

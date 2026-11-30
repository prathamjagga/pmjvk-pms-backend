"use strict";

/*
 * Rebuild SPARSH money on public."projectFinancialDetails" from
 * pmjvkfms."fmsSparshBill".
 *
 * Buckets (case-insensitive, trimmed):
 *   Closed   -> billed
 *   Rejected -> ignored
 *   anything else, including blank -> held
 *
 * Multi-project bills use each projectAllocations slice.
 * Single-project bills use grossAmount (netAmount when gross is 0),
 * centerShareBill, stateShareBill.
 *
 * Units written:
 *   total_billed_amount / total_billed_amount_rupees  rupees (same number)
 *   central_share_bill / state_share_bill             rupees
 *   held_amount_rupees / held_amount_central_rupees   rupees
 *   held_amount / held_amount_central                 lakhs = rupees / 100000
 *
 * Every financial row is set. Projects with no Closed/held SPARSH slice
 * get 0 in all eight columns. hasActiveSparshBills is not touched.
 *
 *   node scripts/recomputeSparshFinancials.js
 *   node scripts/recomputeSparshFinancials.js --apply
 *
 * Without --apply it only prints what would change.
 * Uses DB* from .env (same as the rest of PMS backend scripts).
 */

require("dotenv").config();

const db = require("../models");

const apply = process.argv.includes("--apply");

const buildSlicesSql = (hasProjectAllocations) => `
DROP TABLE IF EXISTS pg_temp.sparsh_fin_slices;
DROP TABLE IF EXISTS pg_temp.sparsh_fin_resolved;
DROP TABLE IF EXISTS pg_temp.sparsh_fin_proposed;

CREATE TEMP TABLE sparsh_fin_slices AS
WITH
${hasProjectAllocations ? `multi AS (
    SELECT
        b.id AS bill_id,
        btrim(a->>'projectId') AS project_key,
        COALESCE(NULLIF(a->>'grossAmount', '')::numeric, 0) AS gross_rupees,
        COALESCE(NULLIF(a->>'centerShareBill', '')::numeric, 0) AS center_rupees,
        COALESCE(NULLIF(a->>'stateShareBill', '')::numeric, 0) AS state_rupees,
        b."billStatus" AS bill_status,
        CASE
            WHEN lower(btrim(COALESCE(b."billStatus", ''))) = 'closed' THEN 'billed'
            WHEN lower(btrim(COALESCE(b."billStatus", ''))) = 'rejected' THEN 'ignored'
            ELSE 'held'
        END AS bucket,
        'allocation'::text AS source
    FROM pmjvkfms."fmsSparshBill" b
    CROSS JOIN LATERAL jsonb_array_elements(b."projectAllocations") AS a
    WHERE b."projectAllocations" IS NOT NULL
      AND jsonb_typeof(b."projectAllocations") = 'array'
      AND jsonb_array_length(b."projectAllocations") > 0
),` : ""}
single AS (
    SELECT
        b.id AS bill_id,
        btrim(COALESCE(b."projectId", '')) AS project_key,
        COALESCE(NULLIF(b."grossAmount", 0), b."netAmount", 0)::numeric AS gross_rupees,
        COALESCE(b."centerShareBill", 0)::numeric AS center_rupees,
        COALESCE(b."stateShareBill", 0)::numeric AS state_rupees,
        b."billStatus" AS bill_status,
        CASE
            WHEN lower(btrim(COALESCE(b."billStatus", ''))) = 'closed' THEN 'billed'
            WHEN lower(btrim(COALESCE(b."billStatus", ''))) = 'rejected' THEN 'ignored'
            ELSE 'held'
        END AS bucket,
        'bill'::text AS source
    FROM pmjvkfms."fmsSparshBill" b
    ${hasProjectAllocations ? `WHERE b."projectAllocations" IS NULL
       OR jsonb_typeof(b."projectAllocations") <> 'array'
       OR jsonb_array_length(b."projectAllocations") = 0` : ""}
)
${hasProjectAllocations ? "SELECT * FROM multi UNION ALL" : ""}
SELECT * FROM single;

CREATE TEMP TABLE sparsh_fin_resolved AS
WITH exact_id AS (
    SELECT s.*, p."Id" AS project_id, 'id'::text AS match_via
      FROM sparsh_fin_slices s
      JOIN projects p ON p."Id" = s.project_key
     WHERE s.project_key <> ''
),
exact_uid AS (
    SELECT s.*, p."Id" AS project_id, 'projectUniqueId'::text AS match_via
      FROM sparsh_fin_slices s
      JOIN projects p ON p."projectUniqueId" = s.project_key
     WHERE s.project_key <> ''
       AND NOT EXISTS (SELECT 1 FROM projects x WHERE x."Id" = s.project_key)
),
uid_ambiguous AS (
    SELECT project_key
      FROM exact_uid
     GROUP BY project_key
    HAVING COUNT(DISTINCT project_id) > 1
),
ci AS (
    SELECT s.*, p."Id" AS project_id, 'projectUniqueId_ci'::text AS match_via
      FROM sparsh_fin_slices s
      JOIN projects p
        ON lower(p."projectUniqueId") = lower(s.project_key)
     WHERE s.project_key <> ''
       AND NOT EXISTS (SELECT 1 FROM projects x WHERE x."Id" = s.project_key)
       AND NOT EXISTS (SELECT 1 FROM projects x WHERE x."projectUniqueId" = s.project_key)
),
ci_one AS (
    SELECT project_key
      FROM ci
     GROUP BY project_key
    HAVING COUNT(DISTINCT project_id) = 1
)
SELECT * FROM exact_id
UNION ALL
SELECT * FROM exact_uid u
 WHERE NOT EXISTS (SELECT 1 FROM uid_ambiguous a WHERE a.project_key = u.project_key)
UNION ALL
SELECT c.*
  FROM ci c
  JOIN ci_one k ON k.project_key = c.project_key;

CREATE TEMP TABLE sparsh_fin_proposed AS
SELECT
    project_id,
    COALESCE(SUM(gross_rupees)  FILTER (WHERE bucket = 'billed'), 0) AS billed_gross,
    COALESCE(SUM(center_rupees) FILTER (WHERE bucket = 'billed'), 0) AS billed_center,
    COALESCE(SUM(state_rupees)  FILTER (WHERE bucket = 'billed'), 0) AS billed_state,
    COALESCE(SUM(gross_rupees)  FILTER (WHERE bucket = 'held'), 0)   AS held_gross,
    COALESCE(SUM(center_rupees) FILTER (WHERE bucket = 'held'), 0)   AS held_center
  FROM sparsh_fin_resolved
 WHERE bucket IN ('billed', 'held')
 GROUP BY project_id;
`;

const run = async () => {
  console.log(
    `DB ${process.env.DBHOST}:${process.env.DBPORT || 5432}/${process.env.DBNAME} as ${process.env.DBUSERNAME}`
  );

  // One transaction keeps temp tables on the same connection (Sequelize pool).
  const transaction = await db.sequelize.transaction();
  const q = (sql, opts = {}) =>
    db.sequelize.query(sql, {
      transaction,
      type: db.Sequelize.QueryTypes.SELECT,
      ...opts,
    });

  try {
    const [allocationColumnRows] = await db.sequelize.query(
      `SELECT EXISTS (
         SELECT 1
           FROM information_schema.columns
          WHERE table_schema = 'pmjvkfms'
            AND table_name = 'fmsSparshBill'
            AND column_name = 'projectAllocations'
       ) AS "exists"`,
      { transaction }
    );
    await db.sequelize.query(buildSlicesSql(allocationColumnRows[0].exists), {
      transaction,
    });

    console.log("\nSlices by bucket:");
    console.table(
      await q(`
        SELECT bucket, source, COUNT(*)::int AS slices,
               ROUND(SUM(gross_rupees), 2) AS gross_rupees,
               ROUND(SUM(center_rupees), 2) AS center_rupees
          FROM sparsh_fin_slices
         GROUP BY bucket, source
         ORDER BY bucket, source`)
    );

    console.log("\nHeld statuses:");
    console.table(
      await q(`
        SELECT COALESCE(NULLIF(btrim(bill_status), ''), '(blank)') AS bill_status,
               COUNT(*)::int AS slices,
               ROUND(SUM(gross_rupees), 2) AS gross_rupees
          FROM sparsh_fin_slices
         WHERE bucket = 'held'
         GROUP BY 1
         ORDER BY slices DESC`)
    );

    console.log("\nUnmatched project keys (not written):");
    console.table(
      await q(`
        SELECT project_key, bucket, COUNT(*)::int AS slices,
               ROUND(SUM(gross_rupees), 2) AS gross_rupees
          FROM sparsh_fin_slices s
         WHERE project_key <> ''
           AND NOT EXISTS (
                SELECT 1 FROM sparsh_fin_resolved r
                 WHERE r.bill_id = s.bill_id AND r.project_key = s.project_key
           )
         GROUP BY project_key, bucket
         ORDER BY gross_rupees DESC NULLS LAST`)
    );

    console.log("\nBills with empty project key (not written):");
    console.table(
      await q(`
        SELECT bucket, COUNT(*)::int AS slices,
               ROUND(SUM(gross_rupees), 2) AS gross_rupees
          FROM sparsh_fin_slices
         WHERE project_key = ''
         GROUP BY bucket
         ORDER BY bucket`)
    );

    const changes = await q(`
      SELECT
          f."projectId" AS project_id,
          pr."projectUniqueId" AS project_code,
          round(COALESCE(f.total_billed_amount, 0)::numeric, 2) AS billed_before,
          round(COALESCE(p.billed_gross, 0), 2) AS billed_after,
          round(COALESCE(f.central_share_bill, 0)::numeric, 2) AS center_billed_before,
          round(COALESCE(p.billed_center, 0), 2) AS center_billed_after,
          round(COALESCE(f.state_share_bill, 0)::numeric, 2) AS state_billed_before,
          round(COALESCE(p.billed_state, 0), 2) AS state_billed_after,
          round(COALESCE(f.held_amount_rupees, 0)::numeric, 2) AS held_before,
          round(COALESCE(p.held_gross, 0), 2) AS held_after,
          round(COALESCE(f.held_amount_central_rupees, 0)::numeric, 2) AS held_center_before,
          round(COALESCE(p.held_center, 0), 2) AS held_center_after
        FROM "projectFinancialDetails" f
        LEFT JOIN sparsh_fin_proposed p ON p.project_id = f."projectId"
        LEFT JOIN projects pr ON pr."Id" = f."projectId"
       WHERE round(COALESCE(f.total_billed_amount, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.billed_gross, 0), 2)
          OR round(COALESCE(f.total_billed_amount_rupees, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.billed_gross, 0), 2)
          OR round(COALESCE(f.central_share_bill, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.billed_center, 0), 2)
          OR round(COALESCE(f.state_share_bill, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.billed_state, 0), 2)
          OR round(COALESCE(f.held_amount_rupees, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.held_gross, 0), 2)
          OR round(COALESCE(f.held_amount_central_rupees, 0)::numeric, 2)
                 IS DISTINCT FROM round(COALESCE(p.held_center, 0), 2)
          OR round(COALESCE(f.held_amount, 0)::numeric, 6)
                 IS DISTINCT FROM round(COALESCE(p.held_gross, 0) / 100000, 6)
          OR round(COALESCE(f.held_amount_central, 0)::numeric, 6)
                 IS DISTINCT FROM round(COALESCE(p.held_center, 0) / 100000, 6)
       ORDER BY pr."projectUniqueId" NULLS LAST, f."projectId"`);

    const setFromSparsh = changes.filter(
      (r) =>
        Number(r.billed_after) !== 0 ||
        Number(r.held_after) !== 0 ||
        Number(r.center_billed_after) !== 0 ||
        Number(r.state_billed_after) !== 0 ||
        Number(r.held_center_after) !== 0
    ).length;

    console.log("\nRows that would change:");
    console.table(
      changes.map((r) => ({
        project_code: r.project_code,
        billed_before: Number(r.billed_before),
        billed_after: Number(r.billed_after),
        center_before: Number(r.center_billed_before),
        center_after: Number(r.center_billed_after),
        held_before: Number(r.held_before),
        held_after: Number(r.held_after),
        held_center_before: Number(r.held_center_before),
        held_center_after: Number(r.held_center_after),
      }))
    );
    console.log(
      `\nTo update: ${changes.length} (set from SPARSH: ${setFromSparsh}, clear to 0: ${changes.length - setFromSparsh}).`
    );

    if (!apply) {
      await transaction.rollback();
      console.log("Dry run. Re-run with --apply to write these values.");
      return;
    }

    const bak = `projectFinancialDetails_sparsh_bak_${new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14)}`;

    await db.sequelize.query(
      `CREATE TABLE public."${bak}" AS
       SELECT
           "Id",
           "projectId",
           total_billed_amount,
           total_billed_amount_rupees,
           central_share_bill,
           state_share_bill,
           held_amount,
           held_amount_rupees,
           held_amount_central,
           held_amount_central_rupees,
           "updatedAt"
         FROM "projectFinancialDetails"`,
      { transaction }
    );

    const [, meta] = await db.sequelize.query(
      `UPDATE "projectFinancialDetails" f
          SET total_billed_amount = src.billed_gross,
              total_billed_amount_rupees = src.billed_gross,
              central_share_bill = src.billed_center,
              state_share_bill = src.billed_state,
              held_amount_rupees = src.held_gross,
              held_amount = src.held_gross / 100000,
              held_amount_central_rupees = src.held_center,
              held_amount_central = src.held_center / 100000,
              "updatedAt" = NOW()
         FROM (
           SELECT
               f2."Id",
               COALESCE(p.billed_gross, 0) AS billed_gross,
               COALESCE(p.billed_center, 0) AS billed_center,
               COALESCE(p.billed_state, 0) AS billed_state,
               COALESCE(p.held_gross, 0) AS held_gross,
               COALESCE(p.held_center, 0) AS held_center
             FROM "projectFinancialDetails" f2
             LEFT JOIN sparsh_fin_proposed p ON p.project_id = f2."projectId"
         ) src
        WHERE f."Id" = src."Id"
          AND (
               round(COALESCE(f.total_billed_amount, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.billed_gross, 2)
            OR round(COALESCE(f.total_billed_amount_rupees, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.billed_gross, 2)
            OR round(COALESCE(f.central_share_bill, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.billed_center, 2)
            OR round(COALESCE(f.state_share_bill, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.billed_state, 2)
            OR round(COALESCE(f.held_amount_rupees, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.held_gross, 2)
            OR round(COALESCE(f.held_amount_central_rupees, 0)::numeric, 2)
                   IS DISTINCT FROM round(src.held_center, 2)
            OR round(COALESCE(f.held_amount, 0)::numeric, 6)
                   IS DISTINCT FROM round(src.held_gross / 100000, 6)
            OR round(COALESCE(f.held_amount_central, 0)::numeric, 6)
                   IS DISTINCT FROM round(src.held_center / 100000, 6)
          )`,
      { transaction }
    );

    const stillDifferent = await q(`
      SELECT COUNT(*)::int AS n
        FROM "projectFinancialDetails" f
        LEFT JOIN sparsh_fin_proposed p ON p.project_id = f."projectId"
       WHERE round(COALESCE(f.total_billed_amount, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.billed_gross, 0), 2)
          OR round(COALESCE(f.total_billed_amount_rupees, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.billed_gross, 0), 2)
          OR round(COALESCE(f.central_share_bill, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.billed_center, 0), 2)
          OR round(COALESCE(f.state_share_bill, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.billed_state, 0), 2)
          OR round(COALESCE(f.held_amount_rupees, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.held_gross, 0), 2)
          OR round(COALESCE(f.held_amount_central_rupees, 0)::numeric, 2)
             IS DISTINCT FROM round(COALESCE(p.held_center, 0), 2)
          OR round(COALESCE(f.held_amount, 0)::numeric, 6)
             IS DISTINCT FROM round(COALESCE(p.held_gross, 0) / 100000, 6)
          OR round(COALESCE(f.held_amount_central, 0)::numeric, 6)
             IS DISTINCT FROM round(COALESCE(p.held_center, 0) / 100000, 6)`);

    if (Number(stillDifferent[0].n) !== 0) {
      throw new Error(
        `After-check failed: ${stillDifferent[0].n} rows still different`
      );
    }

    await transaction.commit();
    console.log(
      `Updated ${meta?.rowCount ?? changes.length} rows. Backup table: public."${bak}"`
    );

    try {
      const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
      for (const row of changes) {
        await invalidateProjectCaches(row.project_id).catch(() => {});
      }
    } catch {
      // cache helper may be unavailable outside the app; DB write already committed
    }
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.sequelize.close();
  });

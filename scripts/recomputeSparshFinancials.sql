-- Rebuild SPARSH money on public."projectFinancialDetails" from pmjvkfms."fmsSparshBill".
--
-- Buckets (case-insensitive, trimmed):
--   Closed   -> billed
--   Rejected -> ignored
--   anything else, including blank -> held
--
-- Multi-project bills (projectAllocations is a non-empty array) contribute
-- each slice's own grossAmount / centerShareBill / stateShareBill.
-- The bill header totals are not used for those rows.
-- A single-project bill uses grossAmount (netAmount only when gross is 0),
-- centerShareBill, and stateShareBill.
--
-- Units written:
--   total_billed_amount              rupees (same number as total_billed_amount_rupees)
--   total_billed_amount_rupees       rupees
--   central_share_bill               rupees
--   state_share_bill                 rupees
--   held_amount_rupees               rupees
--   held_amount_central_rupees       rupees
--   held_amount                      lakhs = held rupees / 100000
--   held_amount_central              lakhs = held central rupees / 100000
--
-- Every financial row is set. A project with no Closed/held SPARSH slice
-- gets 0 in all eight columns. Old PMJVK bill amounts in these columns
-- are replaced. hasActiveSparshBills is not touched.
--
-- Project keys match projects."Id" first, then projectUniqueId, then a
-- unique case-insensitive projectUniqueId. Unmatched keys are listed and
-- not written.
--
-- HOW TO RUN
--   1. Run this whole file. It builds the proposed totals, prints the
--      checks, applies them, prints the after-check, then ROLLBACK.
--   2. Read the result. Nothing is kept.
--   3. To keep it: comment out ROLLBACK and uncomment COMMIT, then run
--      the APPLY section again in the same session (the temp tables must
--      still exist). Take the backup table with you on COMMIT.
--
-- Do not run this on prod until the preview on a copy has been read.

DROP TABLE IF EXISTS pg_temp.sparsh_fin_slices;
DROP TABLE IF EXISTS pg_temp.sparsh_fin_resolved;
DROP TABLE IF EXISTS pg_temp.sparsh_fin_proposed;

CREATE TEMP TABLE sparsh_fin_slices AS
WITH multi AS (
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
),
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
    WHERE b."projectAllocations" IS NULL
       OR jsonb_typeof(b."projectAllocations") <> 'array'
       OR jsonb_array_length(b."projectAllocations") = 0
)
SELECT * FROM multi
UNION ALL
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

-- ----- Preview. Read these before changing ROLLBACK to COMMIT. -----

-- 1. Bill slices by bucket.
SELECT bucket, source, COUNT(*)::int AS slices,
       ROUND(SUM(gross_rupees), 2) AS gross_rupees,
       ROUND(SUM(center_rupees), 2) AS center_rupees
  FROM sparsh_fin_slices
 GROUP BY bucket, source
 ORDER BY bucket, source;

-- 2. Statuses that are not Closed or Rejected (these go to held).
SELECT COALESCE(NULLIF(btrim(bill_status), ''), '(blank)') AS bill_status,
       COUNT(*)::int AS slices,
       ROUND(SUM(gross_rupees), 2) AS gross_rupees
  FROM sparsh_fin_slices
 WHERE bucket = 'held'
 GROUP BY 1
 ORDER BY slices DESC;

-- 3. Slices with a project key that did not resolve. Not written.
SELECT project_key, bucket, COUNT(*)::int AS slices,
       ROUND(SUM(gross_rupees), 2) AS gross_rupees
  FROM sparsh_fin_slices s
 WHERE project_key <> ''
   AND NOT EXISTS (
        SELECT 1 FROM sparsh_fin_resolved r
         WHERE r.bill_id = s.bill_id AND r.project_key = s.project_key
   )
 GROUP BY project_key, bucket
 ORDER BY gross_rupees DESC NULLS LAST;

-- 4. Bills with no project key. Not written.
SELECT bucket, COUNT(*)::int AS slices,
       ROUND(SUM(gross_rupees), 2) AS gross_rupees
  FROM sparsh_fin_slices
 WHERE project_key = ''
 GROUP BY bucket
 ORDER BY bucket;

-- 5. Same allocation project repeated on one bill.
SELECT bill_id, project_key, COUNT(*)::int AS n
  FROM sparsh_fin_slices
 WHERE source = 'allocation' AND project_key <> ''
 GROUP BY bill_id, project_key
HAVING COUNT(*) > 1;

-- 6. Resolved project with no financial row. Not inserted.
SELECT p.project_id,
       pr."projectUniqueId",
       ROUND(p.billed_gross, 2) AS billed_gross,
       ROUND(p.held_gross, 2) AS held_gross
  FROM sparsh_fin_proposed p
  LEFT JOIN projects pr ON pr."Id" = p.project_id
 WHERE NOT EXISTS (
        SELECT 1 FROM "projectFinancialDetails" f
         WHERE f."projectId" = p.project_id
 );

-- 7. What would change. rows_to_clear = currently non-zero, proposed zero.
SELECT
    COUNT(*)::int AS financial_rows,
    COUNT(*) FILTER (WHERE changed)::int AS rows_changed,
    COUNT(*) FILTER (WHERE changed AND proposed_any)::int AS rows_set_from_sparsh,
    COUNT(*) FILTER (WHERE changed AND NOT proposed_any)::int AS rows_cleared
  FROM (
    SELECT
        (COALESCE(p.billed_gross, 0) <> 0
          OR COALESCE(p.held_gross, 0) <> 0
          OR COALESCE(p.billed_center, 0) <> 0
          OR COALESCE(p.billed_state, 0) <> 0
          OR COALESCE(p.held_center, 0) <> 0) AS proposed_any,
        (
            round(COALESCE(f.total_billed_amount, 0)::numeric, 2)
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
        ) AS changed
      FROM "projectFinancialDetails" f
      LEFT JOIN sparsh_fin_proposed p ON p.project_id = f."projectId"
  ) d;

-- ===== APPLY =====
-- Default is ROLLBACK. Comment ROLLBACK and uncomment COMMIT only after
-- the preview above is accepted.

BEGIN;

DROP TABLE IF EXISTS public."projectFinancialDetails_sparsh_bak_20261126161600";
CREATE TABLE public."projectFinancialDetails_sparsh_bak_20261126161600" AS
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
  FROM "projectFinancialDetails";

UPDATE "projectFinancialDetails" f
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
   );

-- After-check, still inside the transaction. rows_still_different must be 0.
SELECT
    COUNT(*) FILTER (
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
    )::int AS rows_still_different
  FROM "projectFinancialDetails" f
  LEFT JOIN sparsh_fin_proposed p ON p.project_id = f."projectId";

ROLLBACK;
-- COMMIT;

"use strict";

require("dotenv").config();

const db = require("../models");

const REFRESH_SQL = `
WITH unit_totals AS (
  SELECT
    pud."projectId",
    COALESCE(
      SUM(
        CAST(COALESCE(pud."centralRel1", 0) AS NUMERIC)
        + CAST(COALESCE(pud."centralRel2", 0) AS NUMERIC)
        + CAST(COALESCE(pud."centralRel3", 0) AS NUMERIC)
      ),
      0
    ) AS total_central_release,
    COALESCE(
      SUM(
        CAST(COALESCE(pud."stateRel1", 0) AS NUMERIC)
        + CAST(COALESCE(pud."stateRel2", 0) AS NUMERIC)
        + CAST(COALESCE(pud."stateRel3", 0) AS NUMERIC)
      ),
      0
    ) AS total_state_release,
    COALESCE(
      SUM(
        CAST(COALESCE(pud."expCentralShare1", 0) AS NUMERIC)
        + CAST(COALESCE(pud."expCentralShare2", 0) AS NUMERIC)
        + CAST(COALESCE(pud."expCentralShare3", 0) AS NUMERIC)
      ),
      0
    ) AS total_central_expenditure
  FROM "projectUnitDetails" pud
  GROUP BY pud."projectId"
),
pfms_totals AS (
  SELECT
    pf."projectId",
    COALESCE(SUM(CAST(pf."grossAmount" AS NUMERIC)), 0) AS total_billed_amount
  FROM pmjvkfms."fmsSparshBill" pf
  GROUP BY pf."projectId"
),
msdp_first AS (
  SELECT DISTINCT ON (muc.pmjvk_uc_legacy_id)
    muc.pmjvk_uc_legacy_id,
    muc.total_uc_received,
    muc.total_uc_received_state,
    muc.total_uc_pending
  FROM msdp_uc_certificate muc
  ORDER BY muc.pmjvk_uc_legacy_id, muc.id ASC
),
msdp_uc_totals AS (
  SELECT
    muc.pmjvk_uc_legacy_id,
    SUM(CAST(muc.total_uc_received AS NUMERIC)) AS total_uc_received
  FROM msdp_uc_certificate muc
  GROUP BY muc.pmjvk_uc_legacy_id
)
UPDATE "projectFinancialDetails" pfd
SET
  "total_central_release" = COALESCE(ut.total_central_release, 0),
  "total_state_release" = COALESCE(ut.total_state_release, 0),
  "total_central_expenditure" = COALESCE(ut.total_central_expenditure, 0),
  "totalCentralUcReceived" = COALESCE(mut.total_uc_received, 0),
  "totalStateUcReceived" = COALESCE(muc.total_uc_received_state, 0),
  "total_uc_pending" = COALESCE(muc.total_uc_pending, 0),
  "total_billed_amount" = COALESCE(pt.total_billed_amount, 0),
  "updatedAt" = NOW()
FROM projects p
LEFT JOIN unit_totals ut ON ut."projectId" = p."Id"
LEFT JOIN pfms_totals pt ON pt."projectId" = p."projectUniqueId"
LEFT JOIN msdp_first muc ON muc.pmjvk_uc_legacy_id = p."legacyId"
LEFT JOIN msdp_uc_totals mut ON mut.pmjvk_uc_legacy_id = p."legacyId"
WHERE p."Id" = pfd."projectId"
`;

const REFRESH_ONE_SQL = `
${REFRESH_SQL.trim()}
  AND pfd."projectId" = :projectId
`;

const run = async () => {
  const projectId = process.argv[2] || null;
  const transaction = await db.sequelize.transaction();

  try {
    const [result, metadata] = await db.sequelize.query(
      projectId ? REFRESH_ONE_SQL : REFRESH_SQL,
      {
        transaction,
        replacements: projectId ? { projectId } : undefined,
      }
    );

    await transaction.commit();

    const updatedCount =
      metadata?.rowCount ??
      (Array.isArray(result) ? result[1]?.rowCount : undefined) ??
      "unknown";

    console.log(
      projectId
        ? `Refreshed financial aggregates for project ${projectId}`
        : "Refreshed financial aggregates for all projects"
    );
    console.log(`Rows updated: ${updatedCount}`);
  } catch (error) {
    await transaction.rollback();
    console.error("Failed to refresh project financial aggregates:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();

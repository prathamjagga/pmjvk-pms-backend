"use strict";

/**
 * One-off migration: copies rows from the legacy public."pfmsData" table into
 * fms-ms's pmjvkfms."fmsSparshData" (raw transaction grain, one row per
 * unique_txn_id) and pmjvkfms."fmsSparshBill" (per-project-split grain, one
 * row per pfmsData row — pfmsData is already at this grain, since a single
 * PFMS transaction can fund multiple projects via separate rows sharing
 * unique_txn_id/net_amount but differing project_id/gross_amount).
 *
 * Mirrors the pfms_sparsh_bill -> fmsSparshData/fmsSparshBill migration
 * described in project memory (2026-07-26), applied here to pfmsData instead
 * (pfms_sparsh_bill no longer exists in this DB; pfmsData has the identical
 * shape/status-code pattern and is what current app code actually reads).
 *
 * Both source and target live in the same physical Postgres instance
 * (public schema here, pmjvkfms schema for fms-ms), so this runs entirely
 * through this repo's db connection via cross-schema SQL.
 *
 * Usage:
 *   node scripts/migratePfmsDataToSparshTables.js            # dry run, reports only
 *   node scripts/migratePfmsDataToSparshTables.js --run       # actually writes
 *   node scripts/migratePfmsDataToSparshTables.js --run --limit=50   # cap rows per phase, for testing
 */

require("dotenv").config();
const db = require("../models");
const { genrateUUI } = require("../utils/generateUniqueId");

const args = process.argv.slice(2);
const DRY_RUN = !args.includes("--run");
const limitArg = args.find((a) => a.startsWith("--limit="));
const ROW_LIMIT = limitArg ? parseInt(limitArg.split("=")[1], 10) : null;

/* pfmsData.status and fmsSparshBill.status are both refStatuses.legacyId values,
 * just from different ranges (old project-approval codes vs new SPARSH-stage
 * codes). Mapped by meaning, confirmed against the live refStatuses table:
 *   0  (never set)                  -> leave unmapped (status 0, refStatusId null)
 *   3  CLOSED                       -> 3  CLOSED                  (same code, passthrough)
 *   7  NOT APPROVED BY SLC          -> 27 Returned                (sent back for correction)
 *   8  PENDING/RETURNED BY STATE    -> 22 Pending State Approval
 *   9  NOT RECOMMENDED BY MINISTRY  -> 27 Returned                (sent back for correction)
 *   10 PENDING/RETURNED BY MOMA     -> 23 Pending Ministry Approval
 */
const STATUS_MAP = {
  0: { status: 0, refStatusId: null },
  3: { status: 3, refStatusId: "fa12eff4ba9b47c" }, // CLOSED
  7: { status: 27, refStatusId: "0chjazv0egx02pa" }, // Returned
  8: { status: 22, refStatusId: "nsdwv3d6k6aml72" }, // Pending State Approval
  9: { status: 27, refStatusId: "0chjazv0egx02pa" }, // Returned
  10: { status: 23, refStatusId: "o99r87v6ia8d0oq" }, // Pending Ministry Approval
};

const mapStatus = (legacyStatus) => {
  const key = Number(legacyStatus);
  return STATUS_MAP[key] ?? { status: 0, refStatusId: null };
};

async function migrateSparshData(transaction) {
  console.log("\n=== Phase 1: fmsSparshData (raw transaction grain) ===");

  const [rows] = await db.sequelize.query(
    `
    SELECT
      pd.unique_txn_id,
      MIN(pd."stateName") AS "stateName",
      MIN(pd."districtName") AS "districtName",
      MIN(pd.beneficiary_name) AS beneficiary_name,
      MIN(pd.account_no) AS account_no,
      MIN(pd.ifsc_code) AS ifsc_code,
      MIN(pd.payment_file_name) AS payment_file_name,
      MIN(pd.bill_date_pfms) AS bill_date_pfms,
      SUM(pd.gross_amount) AS gross_amount,
      MIN(pd.net_amount) AS net_amount,
      MIN(pd.topup) AS topup,
      MIN(pd."uploadedBy") AS "uploadedBy",
      MIN(pd."stateId") AS "stateId"
    FROM "pfmsData" pd
    WHERE pd.unique_txn_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM pmjvkfms."fmsSparshData" sd WHERE sd.unique_txn_id = pd.unique_txn_id
      )
    GROUP BY pd.unique_txn_id
    ORDER BY pd.unique_txn_id
    ${ROW_LIMIT ? `LIMIT ${ROW_LIMIT}` : ""}
    `,
    { transaction }
  );

  console.log(`Found ${rows.length} distinct unique_txn_id not yet in fmsSparshData.`);

  if (DRY_RUN) {
    console.log("(dry run — no rows written) sample:", rows.slice(0, 3));
    return { inserted: 0, candidates: rows.length };
  }

  let inserted = 0;
  for (const row of rows) {
    await db.sequelize.query(
      `
      INSERT INTO pmjvkfms."fmsSparshData"
        ("Id", "stateName", "districtName", unique_txn_id, beneficiary_name, account_no, ifsc_code,
         payment_file_name, bill_date_pfms, gross_amount, net_amount, topup, "uploadedBy", "stateId",
         "createdAt", "updatedAt")
      VALUES
        (:id, :stateName, :districtName, :unique_txn_id, :beneficiary_name, :account_no, :ifsc_code,
         :payment_file_name, :bill_date_pfms, :gross_amount, :net_amount, :topup, :uploadedBy, :stateId,
         NOW(), NOW())
      `,
      {
        transaction,
        replacements: {
          id: genrateUUI(),
          stateName: row.stateName,
          districtName: row.districtName,
          unique_txn_id: row.unique_txn_id,
          beneficiary_name: row.beneficiary_name,
          account_no: row.account_no,
          ifsc_code: row.ifsc_code,
          payment_file_name: row.payment_file_name,
          bill_date_pfms: row.bill_date_pfms,
          gross_amount: row.gross_amount,
          net_amount: row.net_amount,
          topup: row.topup,
          uploadedBy: row.uploadedBy,
          stateId: row.stateId,
        },
      }
    );
    inserted++;
  }

  console.log(`Inserted ${inserted} rows into fmsSparshData.`);
  return { inserted, candidates: rows.length };
}

async function migrateSparshBill(transaction) {
  console.log("\n=== Phase 2: fmsSparshBill (per-project bill grain) ===");

  const [rows] = await db.sequelize.query(
    `
    SELECT
      pd."Id" AS source_id,
      pd.bill_no,
      p."projectUniqueId" AS project_unique_id,
      pd.state_code,
      pd.dist_code,
      pd.unique_txn_id,
      pd.beneficiary_name,
      pd.account_no,
      pd.ifsc_code,
      pd.payment_file_name,
      pd.bill_date_pfms,
      pd.gross_amount,
      pd.old_gross_amount,
      pd.center_share_bill,
      pd.state_share_bill,
      pd.net_amount,
      pd.topup,
      pd.is_mapped,
      pd.status,
      pd.old_approved_status,
      COALESCE(pd.remark, pd.remarks) AS remark,
      pd.created_by,
      pd.updated_by,
      pd.ministry_updated_by,
      pd.ministry_updated_at,
      pd."stateId",
      pd."billStatus"
    FROM "pfmsData" pd
    LEFT JOIN "projects" p ON p."Id" = pd."projectId"
    WHERE NOT EXISTS (
      SELECT 1 FROM pmjvkfms."fmsSparshBill" sb
      WHERE sb."uniqueTxnId" = pd.unique_txn_id
        AND sb."projectId" IS NOT DISTINCT FROM p."projectUniqueId"
    )
    ORDER BY pd."Id"
    ${ROW_LIMIT ? `LIMIT ${ROW_LIMIT}` : ""}
    `,
    { transaction }
  );

  const unresolvedProject = rows.filter((r) => r.source_id && !r.project_unique_id && r.bill_no);
  const resolvable = rows.filter((r) => r.project_unique_id != null || r.project_unique_id === null);

  console.log(`Found ${rows.length} pfmsData rows not yet in fmsSparshBill.`);
  console.log(`Of these, ${rows.filter((r) => !r.project_unique_id).length} have no matching project (projectId did not resolve) — will be inserted with projectId = NULL, isMapped forced to 0.`);

  if (DRY_RUN) {
    console.log("(dry run — no rows written) sample:", rows.slice(0, 3));
    return { inserted: 0, candidates: rows.length };
  }

  let inserted = 0;
  for (const row of rows) {
    const mapped = mapStatus(row.status);
    const projectResolved = row.project_unique_id != null;

    await db.sequelize.query(
      `
      INSERT INTO pmjvkfms."fmsSparshBill"
        ("billNo", "projectId", "stateCode", "distCode", "uniqueTxnId", "beneficiaryName", "accountNo",
         "ifscCode", "paymentFileName", "billDatePfms", "grossAmount", "oldGrossAmount", "centerShareBill",
         "stateShareBill", "netAmount", "topup", "isMapped", status, "oldApprovedStatus", remark,
         "createdBy", "updatedBy", "ministryUpdatedBy", "ministryUpdatedAt", "stateId", "billStatus",
         "refStatusId")
      VALUES
        (:billNo, :projectId, :stateCode, :distCode, :uniqueTxnId, :beneficiaryName, :accountNo,
         :ifscCode, :paymentFileName, :billDatePfms, :grossAmount, :oldGrossAmount, :centerShareBill,
         :stateShareBill, :netAmount, :topup, :isMapped, :status, :oldApprovedStatus, :remark,
         :createdBy, :updatedBy, :ministryUpdatedBy, :ministryUpdatedAt, :stateId, :billStatus,
         :refStatusId)
      `,
      {
        transaction,
        replacements: {
          billNo: row.bill_no || "0",
          projectId: row.project_unique_id,
          stateCode: row.state_code,
          distCode: row.dist_code,
          uniqueTxnId: row.unique_txn_id,
          beneficiaryName: row.beneficiary_name,
          accountNo: row.account_no,
          ifscCode: row.ifsc_code,
          paymentFileName: row.payment_file_name,
          billDatePfms: row.bill_date_pfms,
          grossAmount: row.gross_amount,
          oldGrossAmount: row.old_gross_amount,
          centerShareBill: row.center_share_bill,
          stateShareBill: row.state_share_bill,
          netAmount: row.net_amount,
          topup: row.topup,
          isMapped: projectResolved ? row.is_mapped ?? 0 : 0,
          status: mapped.status,
          oldApprovedStatus: row.old_approved_status ?? 0,
          remark: row.remark,
          createdBy: row.created_by,
          updatedBy: row.updated_by,
          ministryUpdatedBy: row.ministry_updated_by,
          ministryUpdatedAt: row.ministry_updated_at,
          stateId: row.stateId,
          billStatus: row.billStatus,
          refStatusId: mapped.refStatusId,
        },
      }
    );
    inserted++;
  }

  console.log(`Inserted ${inserted} rows into fmsSparshBill.`);
  return { inserted, candidates: rows.length, unresolvedProjects: rows.filter((r) => !r.project_unique_id).length };
}

async function run() {
  console.log(`Mode: ${DRY_RUN ? "DRY RUN (pass --run to write)" : "LIVE — writing to database"}${ROW_LIMIT ? `, limited to ${ROW_LIMIT} rows/phase` : ""}`);

  const transaction = await db.sequelize.transaction();
  try {
    const dataResult = await migrateSparshData(transaction);
    const billResult = await migrateSparshBill(transaction);

    if (DRY_RUN) {
      await transaction.rollback();
    } else {
      await transaction.commit();
    }

    console.log("\n=== Summary ===");
    console.log("fmsSparshData:", dataResult);
    console.log("fmsSparshBill:", billResult);
    if (DRY_RUN) console.log("\nDry run complete — no changes made. Re-run with --run to apply.");
  } catch (error) {
    await transaction.rollback();
    console.error("Migration failed, rolled back:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
}

run();

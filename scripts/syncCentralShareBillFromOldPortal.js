"use strict";

/*
 * Adds bills that the migration left out of a project's billed totals in
 * projectFinancialDetails, using the old portal's export (19 Oct) to verify each one.
 *
 * Two kinds of bills were left out:
 *   1. Approved PMJVK bills (pmjvk_bills.status 3): flagged is_deleted by the migration,
 *      but counted in the old portal's "Total Central Billed Amount".
 *   2. Closed SPARSH bills filed under the project ID in a different case
 *      (e.g. "tnhl20220119" for TNHL20220119), so they were never linked.
 *
 * For each project the missing bills' central share, state share and gross amount are
 * added to central_share_bill, state_share_bill and total_billed_amount
 * (and total_billed_amount_rupees when it is set). A project is changed only when the
 * new central_share_bill equals the old portal's figure; anything else is reported
 * and left alone. Running it again changes nothing.
 *
 *   node scripts/syncCentralShareBillFromOldPortal.js <old-portal.xlsx> [--ids=A,B] [--apply]
 *
 * Without --apply it only prints what would change.
 */

require("dotenv").config();

const ExcelJS = require("exceljs");
const db = require("../models");

const args = process.argv.slice(2);
const filePath = args.find((a) => !a.startsWith("--"));
const apply = args.includes("--apply");
const onlyIds = (args.find((a) => a.startsWith("--ids=")) || "").slice(6).split(",").filter(Boolean);
const TOLERANCE_RUPEES = 1000; // old export is rounded to 0.01 lakh

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

const readOldPortal = async (file) => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const header = ws.getRow(1).values;
  const idCol = header.indexOf("project_id");
  const billedCol = header.indexOf("total_central_billed_amount");
  if (idCol < 0 || billedCol < 0) {
    throw new Error("Expected project_id and total_central_billed_amount columns");
  }
  const billedRupeesById = new Map();
  ws.eachRow((row, i) => {
    if (i === 1) return;
    const id = String(row.values[idCol] ?? "").trim();
    if (!id) return;
    // Old portal amounts are in lakhs.
    billedRupeesById.set(id, round2(Number(row.values[billedCol] || 0) * 1e5));
  });
  return billedRupeesById;
};

const run = async () => {
  if (!filePath) {
    console.error("Usage: node scripts/syncCentralShareBillFromOldPortal.js <old-portal.xlsx> [--ids=A,B] [--apply]");
    process.exitCode = 1;
    return;
  }

  const oldBilled = await readOldPortal(filePath);
  const ids = onlyIds.length ? onlyIds.filter((id) => oldBilled.has(id)) : [...oldBilled.keys()];

  const rows = await db.sequelize.query(
    `WITH pmjvk AS (
       SELECT b.project_id AS pid,
              SUM(CAST(b.bill_central_share AS NUMERIC)) AS c,
              SUM(CAST(b.bill_state_share AS NUMERIC)) AS s,
              SUM(CAST(b.bill_amount AS NUMERIC)) AS g
       FROM pmjvk_bills b
       WHERE b.status::text = '3'
       GROUP BY b.project_id
     ),
     other_case AS (
       SELECT p."Id" AS pid,
              SUM(CAST(s."centerShareBill" AS NUMERIC)) AS c,
              SUM(CAST(s."stateShareBill" AS NUMERIC)) AS s,
              SUM(CAST(s."grossAmount" AS NUMERIC)) AS g
       FROM pmjvkfms."fmsSparshBill" s
       JOIN projects p ON UPPER(s."projectId") = p."projectUniqueId" AND s."projectId" <> p."projectUniqueId"
       WHERE s.status = 3
       GROUP BY p."Id"
     )
     SELECT p."Id", p."projectUniqueId", fd."Id" AS "fdId",
            COALESCE(fd.central_share_bill, 0)::numeric AS "central",
            COALESCE(fd.state_share_bill, 0)::numeric AS "state",
            COALESCE(fd.total_billed_amount, 0)::numeric AS "gross",
            COALESCE(pmjvk.c, 0) AS "pmjvkC", COALESCE(pmjvk.s, 0) AS "pmjvkS", COALESCE(pmjvk.g, 0) AS "pmjvkG",
            COALESCE(oc.c, 0) AS "otherC", COALESCE(oc.s, 0) AS "otherS", COALESCE(oc.g, 0) AS "otherG"
     FROM projects p
     JOIN "projectFinancialDetails" fd ON fd."projectId" = p."Id"
     LEFT JOIN pmjvk ON pmjvk.pid = p."Id"
     LEFT JOIN other_case oc ON oc.pid = p."Id"
     WHERE p."projectUniqueId" IN (:ids)`,
    { replacements: { ids }, type: db.Sequelize.QueryTypes.SELECT }
  );

  const changes = [];
  const unresolved = [];
  for (const row of rows) {
    const target = oldBilled.get(row.projectUniqueId);
    const central = Number(row.central);
    if (Math.abs(central - target) <= TOLERANCE_RUPEES) continue;

    // Use whichever set of missing bills brings central_share_bill to the old figure.
    const options = [
      { source: "pmjvk_bills", c: +row.pmjvkC, s: +row.pmjvkS, g: +row.pmjvkG },
      { source: "other-case SPARSH", c: +row.otherC, s: +row.otherS, g: +row.otherG },
      {
        source: "pmjvk_bills + other-case SPARSH",
        c: +row.pmjvkC + +row.otherC,
        s: +row.pmjvkS + +row.otherS,
        g: +row.pmjvkG + +row.otherG,
      },
    ];
    const match = options.find((o) => o.c > 0 && Math.abs(central + o.c - target) <= TOLERANCE_RUPEES);
    if (!match) {
      unresolved.push({ projectId: row.projectUniqueId, oldPortal: target, current: central, gap: round2(target - central) });
      continue;
    }

    changes.push({
      grossAdded: round2(match.g),
      projectId: row.projectUniqueId,
      pid: row.Id,
      fdId: row.fdId,
      source: match.source,
      oldPortal: target,
      centralBefore: central,
      centralAfter: round2(central + match.c),
      stateBefore: Number(row.state),
      stateAfter: round2(Number(row.state) + match.s),
      grossBefore: Number(row.gross),
      grossAfter: round2(Number(row.gross) + match.g),
    });
  }

  console.log("\nProjects to update:");
  console.table(changes.map(({ pid, fdId, grossAdded, ...rest }) => rest));
  if (unresolved.length) {
    console.log("\nNot matching the old portal and no missing bills explain it (left unchanged):");
    console.table(unresolved);
  }
  console.log(`\nProjects checked: ${rows.length}. To update: ${changes.length}. Unresolved: ${unresolved.length}.`);
  if (!apply) {
    console.log("Dry run. Re-run with --apply to write these values.");
    return;
  }

  const transaction = await db.sequelize.transaction();
  try {
    for (const change of changes) {
      await db.sequelize.query(
        `UPDATE "projectFinancialDetails"
         SET central_share_bill = :central,
             state_share_bill = :state,
             total_billed_amount = :gross,
             total_billed_amount_rupees = total_billed_amount_rupees + :grossAdded,
             "updatedAt" = NOW()
         WHERE "Id" = :fdId`,
        {
          replacements: {
            central: change.centralAfter,
            state: change.stateAfter,
            gross: change.grossAfter,
            grossAdded: change.grossAdded,
            fdId: change.fdId,
          },
          transaction,
        }
      );
    }
    await transaction.commit();
    console.log(`Updated ${changes.length} projects.`);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
  for (const change of changes) {
    await invalidateProjectCaches(change.pid).catch(() => {});
  }
};

run()
  .catch((error) => {
    console.error("Failed to sync billed totals:", error);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());

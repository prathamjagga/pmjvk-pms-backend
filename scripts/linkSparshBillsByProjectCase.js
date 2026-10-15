require("dotenv").config();

const db = require("../models");

// SPARSH bills mapped in FMS to a project ID typed in a different case (e.g.
// "tnhl20220119" vs PMS "TNHL20220119") never matched a PMS project, so the PMS
// copy in pfmsData kept projectId = NULL. Those bills count in the SPARSH Billed
// card but in no Pending Works year row. This links them by case-insensitive match:
//   - pfmsData.projectId           <- PMS projects.Id (via fmsSparshBill.uniqueTxnId)
//   - fmsSparshBill.projectId      <- the PMS spelling of projectUniqueId
//
//   node scripts/linkSparshBillsByProjectCase.js           # dry run
//   node scripts/linkSparshBillsByProjectCase.js --apply   # update in one transaction

const APPLY = process.argv.includes("--apply");

const run = async () => {
  const fmsRows = await db.sequelize.query(
    `SELECT b.id AS "Id", b."uniqueTxnId", b."projectId" AS fms_project_id, b."centerShareBill",
            p."Id" AS pms_project_id, p."projectUniqueId"
     FROM pmjvkfms."fmsSparshBill" b
     JOIN projects p ON UPPER(p."projectUniqueId") = UPPER(b."projectId")
     WHERE b."projectId" IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM projects px WHERE px."projectUniqueId" = b."projectId")`,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  // A pfmsData bill is linked only when its transaction maps to exactly one PMS project;
  // a transaction split across several projects in FMS can't be assigned to one of them
  const resolved = await db.sequelize.query(
    `SELECT s."Id", s.unique_txn_id, s.center_share_bill,
            COUNT(DISTINCT p."Id") AS project_count,
            MIN(p."Id") AS pms_project_id,
            STRING_AGG(DISTINCT p."projectUniqueId", ', ') AS project_unique_ids
     FROM "pfmsData" s
     JOIN pmjvkfms."fmsSparshBill" b ON b."uniqueTxnId" = s.unique_txn_id
     JOIN projects p ON UPPER(p."projectUniqueId") = UPPER(b."projectId")
     WHERE s."projectId" IS NULL
     GROUP BY s."Id", s.unique_txn_id, s.center_share_bill`,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  const pfmsRows = resolved.filter((r) => Number(r.project_count) === 1);
  const ambiguous = resolved.filter((r) => Number(r.project_count) > 1);

  console.log(`fmsSparshBill rows with a case-mismatched project ID: ${fmsRows.length}`);
  fmsRows.forEach((r) => console.log(JSON.stringify({ txn: r.uniqueTxnId, from: r.fms_project_id, to: r.projectUniqueId, centerShareBill: r.centerShareBill })));
  console.log(`\npfmsData bills with no projectId that resolve to one project (will link): ${pfmsRows.length}`);
  pfmsRows.forEach((r) => console.log(JSON.stringify({ txn: r.unique_txn_id, project: r.project_unique_ids, centerShareBill: r.center_share_bill })));
  console.log(`\npfmsData bills mapped to several projects in FMS (left unlinked, review manually): ${ambiguous.length}`);
  ambiguous.forEach((r) => console.log(JSON.stringify({ txn: r.unique_txn_id, projects: r.project_unique_ids, centerShareBill: r.center_share_bill })));

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to update these rows.");
    return;
  }

  await db.sequelize.transaction(async (transaction) => {
    for (const r of fmsRows) {
      await db.sequelize.query(
        `UPDATE pmjvkfms."fmsSparshBill" SET "projectId" = :projectUniqueId WHERE id = :id`,
        { replacements: { projectUniqueId: r.projectUniqueId, id: r.Id }, transaction }
      );
    }
    for (const r of pfmsRows) {
      await db.sequelize.query(
        `UPDATE "pfmsData" SET "projectId" = :projectId WHERE "Id" = :id AND "projectId" IS NULL`,
        { replacements: { projectId: r.pms_project_id, id: r.Id }, transaction }
      );
    }
  });
  console.log(`\nUpdated ${fmsRows.length} fmsSparshBill and ${pfmsRows.length} pfmsData row(s). Clear the dashboard cache in Redis.`);
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

"use strict";

/*
 * Sets projectFinancialDetails."totalCentralUcReceived" to the sum of all of a
 * project's UC certificates (msdp_uc_certificate, matched on legacyId).
 *
 * The migration took only the first certificate (by id), so projects with more than
 * one certificate were short. The old portal's total_uc_received equals this sum for
 * every project (checked against the 19 Oct export). Values are in lakhs.
 * Running it again changes nothing.
 *
 *   node scripts/syncCentralUcReceivedFromCertificates.js [--ids=A,B] [--apply]
 *
 * Without --apply it only prints what would change.
 */

require("dotenv").config();

const db = require("../models");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const onlyIds = (args.find((a) => a.startsWith("--ids=")) || "").slice(6).split(",").filter(Boolean);

const run = async () => {
  const rows = await db.sequelize.query(
    `WITH uc AS (
       SELECT pmjvk_uc_legacy_id AS legacy_id,
              SUM(CAST(total_uc_received AS NUMERIC)) AS total,
              COUNT(*) AS certificates
       FROM msdp_uc_certificate
       GROUP BY pmjvk_uc_legacy_id
     )
     SELECT p."Id", p."projectUniqueId", fd."Id" AS "fdId", uc.certificates,
            COALESCE(fd."totalCentralUcReceived", 0)::numeric AS "before",
            uc.total AS "after"
     FROM projects p
     JOIN "projectFinancialDetails" fd ON fd."projectId" = p."Id"
     JOIN uc ON uc.legacy_id = p."legacyId"
     WHERE (p."isDeleted" IS NULL OR p."isDeleted" = 0)
       AND ABS(COALESCE(fd."totalCentralUcReceived", 0)::numeric - uc.total) >= 0.00001
       ${onlyIds.length ? `AND p."projectUniqueId" IN (:ids)` : ""}`,
    { replacements: { ids: onlyIds }, type: db.Sequelize.QueryTypes.SELECT }
  );

  console.log("\nProjects to update (lakhs):");
  console.table(rows.map((r) => ({
    projectId: r.projectUniqueId,
    certificates: Number(r.certificates),
    before: Number(r.before),
    after: Number(r.after),
  })));
  console.log(`\nTo update: ${rows.length}.`);
  if (!apply) {
    console.log("Dry run. Re-run with --apply to write these values.");
    return;
  }

  const transaction = await db.sequelize.transaction();
  try {
    for (const row of rows) {
      await db.sequelize.query(
        `UPDATE "projectFinancialDetails"
         SET "totalCentralUcReceived" = :total, "updatedAt" = NOW()
         WHERE "Id" = :fdId`,
        { replacements: { total: row.after, fdId: row.fdId }, transaction }
      );
    }
    await transaction.commit();
    console.log(`Updated ${rows.length} projects.`);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }

  const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
  for (const row of rows) {
    await invalidateProjectCaches(row.Id).catch(() => {});
  }
};

run()
  .catch((error) => {
    console.error("Failed to sync UC received:", error);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());

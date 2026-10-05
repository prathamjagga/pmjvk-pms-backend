// Applies a previously-fetched Nigrani records dump (see fetchNigraniRecords.js)
// straight to the DB via syncRecords — no network call to the SOAP source at all.
//
// Usage: node scratch/applyNigraniRecords.js [records.json] [--dry-run] [--with-attachments]
//   (default)           only projectUnitDetails.lat/lng are updated
//   --with-attachments  also syncs attachments rows (NO file download — rows keep the
//                       remote Nigrani URL). Never creates officer users and never
//                       touches userProjects; officers are only matched to existing users.
//   --dry-run           compute stats only, no DB writes
const fs = require("fs");
const path = require("path");
const db = require("../models");
const svc = require("../services/nigraniGeotagSyncService");

async function main() {
  const inPath =
    process.argv.slice(2).find((a) => !a.startsWith("--")) ||
    path.join(__dirname, "nigraniRecords.json");
  const dryRun = process.argv.includes("--dry-run");
  const syncAttachments = process.argv.includes("--with-attachments");
  console.log(
    `Reading records from ${inPath} (dryRun=${dryRun}, syncAttachments=${syncAttachments})`
  );
  const records = JSON.parse(fs.readFileSync(inPath, "utf8"));
  console.log(`Loaded ${records.length} records. Applying...`);
  const stats = await svc.syncRecords(records, { dryRun, syncAttachments });
  console.log("Result:", stats);

  if (!dryRun && (stats.updated > 0 || stats.attachmentsCreated > 0 || stats.attachmentsUpdated > 0)) {
    await require("../utils/cacheInvalidation").invalidateDashboardCache();
    console.log("Dashboard cache invalidated.");
  }
}

main()
  .catch((err) => console.error("Apply failed:", err))
  .finally(() => db.sequelize.close());

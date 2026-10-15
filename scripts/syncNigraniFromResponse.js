"use strict";

/**
 * Applies a Nigrani SOAP response to the DB — everything the Nigrani sync does.
 * Downloading attachment files is optional (--download).
 *
 *   projectUnitDetails : lat, lng (force-override), isNigrani, isGeotagged,
 *                        nigraniCurrentStatus
 *   attachments        : creates new rows (path = remote Nigrani URL, or the local
 *                        /uploads path when --download is given),
 *                        patches createdAt/progress/createdBy/lat/lng on existing
 *                        rows, and MOVES rows that sit under the wrong unit
 *                        (left over from the old unitId matching) to the right one.
 *
 * Units are matched on projectUnitDetails.unitCode == response UnitID.
 * Officer users are never created and userProjects are never touched unless you
 * pass --create-officers / --link-userprojects.
 * isNigrani/isGeotagged are only SET for units present in the response; units
 * missing from it are never reset.
 *
 * Usage:
 *   node scripts/syncNigraniFromResponse.js --dry-run
 *   node scripts/syncNigraniFromResponse.js                 (live)
 *   node scripts/syncNigraniFromResponse.js --fetch         (fetch fresh from SOAP, save, apply)
 *
 * Options:
 *   --file <path>        response JSON (default scratch/nigraniRecords.json)
 *   --fetch              fetch a fresh response from the SOAP source and save it to --file first
 *   --dry-run            compute and print stats only, no DB writes
 *   --download           also download NEW attachment files via the file-server
 *                        microservice (needs FILE_SERVER_URL; path becomes local
 *                        /uploads/..., sourceUrl keeps the Nigrani URL)
 *   --skip-attachments   only lat/lng (+ flags)
 *   --skip-flags         do not touch isNigrani/isGeotagged/nigraniCurrentStatus
 *   --create-officers    also create missing Nigrani officer users
 *   --link-userprojects  also write officer -> unit userProjects links
 *   --no-backup          skip the pre-run backup tables (not recommended)
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const db = require("../models");
const svc = require("../services/nigraniGeotagSyncService");

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

const FILE = path.resolve(
  valueOf("--file") || path.join(__dirname, "..", "scratch", "nigraniRecords.json")
);
const DRY_RUN = has("--dry-run");

// Backups keep the FIRST snapshot of the day (CREATE TABLE IF NOT EXISTS), so a
// re-run the same day never overwrites the pre-change state.
const createBackups = async () => {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const unitTable = `projectUnitDetails_nigrani_bak_${stamp}`;
  const attTable = `attachments_nigrani_bak_${stamp}`;

  await db.sequelize.query(
    `CREATE TABLE IF NOT EXISTS "${unitTable}" AS
       SELECT "Id","unitCode","lat","lng","isNigrani","isGeotagged","nigraniCurrentStatus","updatedAt"
       FROM "projectUnitDetails"`
  );
  await db.sequelize.query(
    `CREATE TABLE IF NOT EXISTS "${attTable}" AS
       SELECT "Id","entityId","entityType","path","createdAt","progress","createdBy","updatedBy","lat","lng"
       FROM "attachments"
       WHERE "entityType" IN ('${svc.IMAGE_ENTITY_TYPE}','${svc.VIDEO_ENTITY_TYPE}','${svc.AUDIO_ENTITY_TYPE}')`
  );
  console.log(`Backups ready: "${unitTable}", "${attTable}"`);
  return { unitTable, attTable };
};

const loadRecords = async () => {
  if (has("--fetch")) {
    console.log("Fetching fresh Nigrani response from SOAP (this can take ~25 min)...");
    const records = await svc.fetchAllRecords({
      onPageFetched: ({ page, pageCount, total }) =>
        console.log(`  page ${page}: +${pageCount} (total ${total})`),
    });
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(records));
    console.log(`Saved ${records.length} records to ${FILE}`);
    return records;
  }
  console.log(`Reading response from ${FILE}`);
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
};

const main = async () => {
  const withAttachments = !has("--skip-attachments");
  const syncOptions = {
    syncAttachments: withAttachments,
    repointMisattachedAttachments: withAttachments,
    downloadAttachments: withAttachments && has("--download"),
    syncNigraniFlags: !has("--skip-flags"),
    createOfficerUsers: has("--create-officers"),
    syncUserProjects: has("--link-userprojects"),
  };
  console.log(
    `Mode: ${DRY_RUN ? "DRY-RUN (no DB writes)" : "LIVE"} | options: ${JSON.stringify(syncOptions)}`
  );

  const records = await loadRecords();
  console.log(`Loaded ${records.length} records.`);

  if (!DRY_RUN && !has("--no-backup")) await createBackups();

  const result = await svc.executeNigraniGeotagSync({
    dryRun: DRY_RUN,
    records,
    syncOptions,
  });

  const { errors, geoStatusCounts, ...summary } = result;
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(summary, null, 2));
  console.log("geoStatusCounts:", JSON.stringify(geoStatusCounts));
  if (errors && errors.length > 0) {
    console.log(`\n${errors.length} error(s), first 10:`);
    console.log(JSON.stringify(errors.slice(0, 10), null, 2));
  }
  if (!DRY_RUN) console.log("\nDashboard cache invalidated (if anything changed).");
};

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.sequelize.close();
    process.exit(process.exitCode || 0);
  });

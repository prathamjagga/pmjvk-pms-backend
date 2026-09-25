// Applies a previously-fetched Nigrani records dump (see fetchNigraniRecords.js)
// straight to the DB via syncRecords — no network call to the SOAP source at all.
// Usage: node scratch/applyNigraniRecords.js [path-to-records.json] [--dry-run]
const fs = require("fs");
const path = require("path");
const db = require("../models");
const svc = require("../services/nigraniGeotagSyncService");

async function main() {
  const inPath = process.argv[2] || path.join(__dirname, "nigraniRecords.json");
  const dryRun = process.argv.includes("--dry-run");
  console.log(`Reading records from ${inPath} (dryRun=${dryRun})`);
  const records = JSON.parse(fs.readFileSync(inPath, "utf8"));
  console.log(`Loaded ${records.length} records. Applying lat/lng updates...`);
  const stats = await svc.syncRecords(records, { dryRun });
  console.log("Result:", stats);
}

main()
  .catch((err) => console.error("Apply failed:", err))
  .finally(() => db.sequelize.close());

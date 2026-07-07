"use strict";

/**
 * syncLatLngFromGoimoma.js
 *
 * CLI wrapper around services/nigraniGeotagSyncService.js
 *
 * Usage:
 *   node scripts/syncLatLngFromGoimoma.js             # dry-run (no DB writes)
 *   node scripts/syncLatLngFromGoimoma.js --run        # live update.
 *   node scripts/syncLatLngFromGoimoma.js --discover   # print raw page-1 response and exit.
 *   node scripts/syncLatLngFromGoimoma.js --save       # fetch all pages, save to JSON file, no DB writes
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const db = require("../models");
const {
  fetchSoapPage,
  parsePageRecords,
  fetchAllRecords,
  syncNigraniGeotagData,
  LAT_FIELD,
  LNG_FIELD,
} = require("../services/nigraniGeotagSyncService");

const discover = async () => {
  console.log("Fetching page 1 for discovery…");
  const rawText = await fetchSoapPage(1);
  console.log(`\n=== RAW RESPONSE (first 1000 chars) ===`);
  console.log(rawText.slice(0, 1000));

  const records = await parsePageRecords(rawText);
  console.log(`\n=== PARSED RECORD COUNT: ${records.length} ===`);
  if (records.length > 0) {
    console.log(`\n=== FIELD NAMES ===`);
    console.log(Object.keys(records[0]).join(", "));
    console.log(`\n=== FIRST RECORD (top-level fields only) ===`);
    const preview = {};
    for (const [k, v] of Object.entries(records[0])) {
      preview[k] = Array.isArray(v) ? `[Array(${v.length})]` : v;
    }
    console.log(JSON.stringify(preview, null, 2));
  }
};

const run = async (isDryRun) => {
  console.log(`Mode: ${isDryRun ? "DRY-RUN (no DB writes)" : "LIVE UPDATE"}\n`);

  const stats = await syncNigraniGeotagData({
    dryRun: isDryRun,
    onPageFetched: ({ page, pageCount, total }) => {
      console.log(`  Page ${page}: ${pageCount} records (total so far: ${total})`);
    },
  });

  console.log(`\nTotal API records fetched: ${stats.fetched}`);
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(stats, null, 2));

  if (stats.errors.length > 0) {
    console.log("\nFirst 10 errors:");
    console.log(JSON.stringify(stats.errors.slice(0, 10), null, 2));
  }
};

const saveToFile = async () => {
  console.log("Mode: FETCH & SAVE (no DB writes)\n");
  const records = await fetchAllRecords({
    onPageFetched: ({ page, pageCount, total }) => {
      console.log(`  Page ${page}: ${pageCount} records (total so far: ${total})`);
    },
  });
  console.log(`\nTotal records fetched: ${records.length}`);

  if (records.length === 0) {
    console.log("No records to save.");
    return;
  }

  const outDir = path.join(__dirname, "../scratch");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const outFile = path.join(outDir, "goimoma_all_records.json");
  fs.writeFileSync(outFile, JSON.stringify(records, null, 2), "utf8");

  console.log(`\nSaved to: ${outFile}`);
  console.log(`   Total records : ${records.length}`);
  console.log(`   With lat/lng  : ${records.filter((r) => r[LAT_FIELD] && r[LNG_FIELD]).length}`);
  console.log(`   Without lat/lng: ${records.filter((r) => !r[LAT_FIELD] || !r[LNG_FIELD]).length}`);
};

(async () => {
  const args = process.argv.slice(2);

  if (args.includes("--discover")) {
    await discover();
    process.exit(0);
  }

  if (args.includes("--save")) {
    await saveToFile();
    process.exit(0);
  }

  const isDryRun = !args.includes("--run");
  await run(isDryRun);
})()
  .catch((err) => {
    console.error("Fatal error:", err.message);
    process.exit(1);
  })
  .finally(async () => {
    await db.sequelize.close();
  });

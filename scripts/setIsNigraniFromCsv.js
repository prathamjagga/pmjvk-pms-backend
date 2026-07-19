"use strict";

/**
 * Backfill Nigrani flags from nigrani.csv (legacy source of truth).
 *
 * Matching key: CSV "Project ID"  <->  projectUnitDetails.unitCode
 * (e.g. AMUED20200001/1)
 *
 * In a single transaction:
 *   1) isNigrani = 0 for all units
 *   2) isGeotagged = 0 for all units
 *   3) nigraniCurrentStatus = NULL for all units
 *   4) isNigrani = 1 for every CSV Project ID
 *   5) isGeotagged = 1 for CSV rows with Geo Tagged Status = Yes
 *   6) nigraniCurrentStatus from CSV Current Status
 *        Completed         → 'completed'
 *        Work in Progress  → 'wip'
 *        Not Started       → 'notStarted'
 *        New               → 'new'  (kept separate; not mapped to notStarted)
 *
 * Does NOT touch noOfUnitsCompleted / WIP / NotStarted (shared PMJVK fields).
 *
 * Usage:
 *   node scripts/setIsNigraniFromCsv.js
 *   node scripts/setIsNigraniFromCsv.js --dry-run
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const CSV_PATH = path.join(__dirname, "..", "nigrani.csv");
const DRY_RUN = process.argv.includes("--dry-run");

const pool = new Pool({
  host: process.env.DBHOST,
  port: Number(process.env.DBPORT || 5432),
  user: process.env.DBUSERNAME,
  password: process.env.DBPASSWORD,
  database: process.env.DBNAME,
});

/** Minimal CSV line parser that respects double-quoted fields. */
const parseCsvLine = (line) => {
  const cells = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
};

/** Map legacy CSV Current Status → nigraniCurrentStatus value. */
const mapCsvCurrentStatus = (raw) => {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "completed" || v === "complete") return "completed";
  if (
    v === "work in progress" ||
    v === "wip" ||
    v === "ongoing" ||
    v === "in progress"
  ) {
    return "wip";
  }
  if (v === "new") return "new";
  if (v === "not started" || v === "not started yet" || v === "") {
    return "notStarted";
  }
  return "notStarted";
};

const loadFlagsFromCsv = () => {
  const raw = fs.readFileSync(CSV_PATH, "utf8");
  const lines = raw.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) {
    throw new Error(`No data rows found in ${CSV_PATH}`);
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const projectIdIdx = headers.findIndex(
    (h) => h.toLowerCase() === "project id"
  );
  const geoStatusIdx = headers.findIndex(
    (h) => h.toLowerCase() === "geo tagged status"
  );
  const currentStatusIdx = headers.findIndex(
    (h) => h.toLowerCase() === "current status"
  );
  if (projectIdIdx < 0) {
    throw new Error(
      `Column "Project ID" not found in ${CSV_PATH}. Headers: ${headers.join(", ")}`
    );
  }
  if (geoStatusIdx < 0) {
    throw new Error(
      `Column "Geo Tagged Status" not found in ${CSV_PATH}. Headers: ${headers.join(", ")}`
    );
  }
  if (currentStatusIdx < 0) {
    throw new Error(
      `Column "Current Status" not found in ${CSV_PATH}. Headers: ${headers.join(", ")}`
    );
  }

  // Dedupe by unitCode:
  // - geotagged if ANY row says Yes
  // - status from the last Geo=Yes row when geotagged, else last row overall
  const byCode = new Map();
  const rawStatusCounts = {};

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const code = String(cells[projectIdIdx] ?? "").trim();
    if (!code) continue;

    const geoYes =
      String(cells[geoStatusIdx] ?? "")
        .trim()
        .toLowerCase() === "yes";
    const rawStatus = String(cells[currentStatusIdx] ?? "").trim();
    rawStatusCounts[rawStatus || "(blank)"] =
      (rawStatusCounts[rawStatus || "(blank)"] || 0) + 1;

    const bucket = mapCsvCurrentStatus(rawStatus);
    const prev = byCode.get(code);
    if (!prev) {
      byCode.set(code, {
        isGeotagged: geoYes,
        statusBucket: bucket,
        geoStatusBucket: geoYes ? bucket : null,
      });
      continue;
    }

    prev.isGeotagged = prev.isGeotagged || geoYes;
    prev.statusBucket = bucket;
    if (geoYes) prev.geoStatusBucket = bucket;
  }

  for (const meta of byCode.values()) {
    if (meta.isGeotagged && meta.geoStatusBucket) {
      meta.statusBucket = meta.geoStatusBucket;
    }
  }

  const allCodes = [];
  const geotaggedCodes = [];
  const completedCodes = [];
  const wipCodes = [];
  const notStartedCodes = [];
  const newCodes = [];

  for (const [code, meta] of byCode) {
    allCodes.push(code);
    if (meta.isGeotagged) geotaggedCodes.push(code);
    if (meta.statusBucket === "completed") completedCodes.push(code);
    else if (meta.statusBucket === "wip") wipCodes.push(code);
    else if (meta.statusBucket === "new") newCodes.push(code);
    else notStartedCodes.push(code);
  }

  return {
    allCodes,
    geotaggedCodes,
    completedCodes,
    wipCodes,
    notStartedCodes,
    newCodes,
    rawStatusCounts,
  };
};

const run = async () => {
  const {
    allCodes,
    geotaggedCodes,
    completedCodes,
    wipCodes,
    notStartedCodes,
    newCodes,
    rawStatusCounts,
  } = loadFlagsFromCsv();

  console.log(`CSV: ${CSV_PATH}`);
  console.log(`Unique Project ID / unitCode values: ${allCodes.length}`);
  console.log(`Geo Tagged Status = Yes: ${geotaggedCodes.length}`);
  console.log(
    `Geo Tagged Status = No (approx): ${allCodes.length - geotaggedCodes.length}`
  );
  console.log(`Current Status raw counts:`, rawStatusCounts);
  console.log(
    `Mapped nigraniCurrentStatus: completed=${completedCodes.length}, wip=${wipCodes.length}, notStarted=${notStartedCodes.length}, new=${newCodes.length}`
  );
  console.log(DRY_RUN ? "Mode: DRY RUN (rolling back)\n" : "Mode: APPLY\n");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const before = await client.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE "isNigrani" = 1)::int AS already_nigrani,
        COUNT(*) FILTER (WHERE "isGeotagged" = 1)::int AS already_geotagged,
        COUNT(*) FILTER (WHERE "nigraniCurrentStatus" IS NOT NULL)::int AS already_status
      FROM "projectUnitDetails"
    `);
    console.log(
      `Before: total=${before.rows[0].total}, isNigrani=1=${before.rows[0].already_nigrani}, isGeotagged=1=${before.rows[0].already_geotagged}, nigraniCurrentStatus set=${before.rows[0].already_status}`
    );

    const resetNigrani = await client.query(`
      UPDATE "projectUnitDetails"
      SET "isNigrani" = 0
      WHERE "isNigrani" <> 0
    `);
    console.log(`Reset isNigrani=0: ${resetNigrani.rowCount} row(s) updated`);

    const resetGeotagged = await client.query(`
      UPDATE "projectUnitDetails"
      SET "isGeotagged" = 0
      WHERE "isGeotagged" <> 0
    `);
    console.log(
      `Reset isGeotagged=0: ${resetGeotagged.rowCount} row(s) updated`
    );

    const resetStatus = await client.query(`
      UPDATE "projectUnitDetails"
      SET "nigraniCurrentStatus" = NULL
      WHERE "nigraniCurrentStatus" IS NOT NULL
    `);
    console.log(
      `Reset nigraniCurrentStatus=NULL: ${resetStatus.rowCount} row(s) updated`
    );

    const matched = await client.query(
      `
      SELECT COUNT(*)::int AS matched_rows,
             COUNT(DISTINCT BTRIM(u."unitCode"))::int AS matched_codes
      FROM "projectUnitDetails" u
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [allCodes]
    );
    console.log(
      `CSV codes matching DB unitCode: ${matched.rows[0].matched_codes} codes / ${matched.rows[0].matched_rows} row(s)`
    );

    const missing = await client.query(
      `
      SELECT COUNT(*)::int AS missing_codes
      FROM unnest($1::text[]) AS code
      WHERE NOT EXISTS (
        SELECT 1
        FROM "projectUnitDetails" u
        WHERE BTRIM(u."unitCode") = BTRIM(code)
      )
      `,
      [allCodes]
    );
    console.log(`CSV codes with no DB match: ${missing.rows[0].missing_codes}`);

    const setNigrani = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "isNigrani" = 1,
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [allCodes]
    );
    console.log(`Set isNigrani=1: ${setNigrani.rowCount} row(s) updated`);

    const setGeotagged = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "isGeotagged" = 1,
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [geotaggedCodes]
    );
    console.log(`Set isGeotagged=1: ${setGeotagged.rowCount} row(s) updated`);

    const setCompleted = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "nigraniCurrentStatus" = 'completed',
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [completedCodes]
    );
    console.log(
      `Set nigraniCurrentStatus=completed: ${setCompleted.rowCount} row(s)`
    );

    const setWip = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "nigraniCurrentStatus" = 'wip',
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [wipCodes]
    );
    console.log(`Set nigraniCurrentStatus=wip: ${setWip.rowCount} row(s)`);

    const setNotStarted = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "nigraniCurrentStatus" = 'notStarted',
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [notStartedCodes]
    );
    console.log(
      `Set nigraniCurrentStatus=notStarted: ${setNotStarted.rowCount} row(s)`
    );

    const setNew = await client.query(
      `
      UPDATE "projectUnitDetails" AS u
      SET "nigraniCurrentStatus" = 'new',
          "updatedAt" = NOW()
      WHERE BTRIM(u."unitCode") = ANY($1::text[])
      `,
      [newCodes]
    );
    console.log(`Set nigraniCurrentStatus=new: ${setNew.rowCount} row(s)`);

    const after = await client.query(`
      SELECT
        COUNT(*) FILTER (WHERE "isNigrani" = 1)::int AS nigrani_count,
        COUNT(*) FILTER (WHERE "isNigrani" = 1 AND "isGeotagged" = 1)::int AS nigrani_geo,
        COUNT(*) FILTER (WHERE "isNigrani" = 1 AND COALESCE("isGeotagged", 0) = 0)::int AS nigrani_non_geo,
        COUNT(*) FILTER (
          WHERE "isNigrani" = 1 AND "isGeotagged" = 1
            AND "nigraniCurrentStatus" = 'completed'
        )::int AS geo_completed,
        COUNT(*) FILTER (
          WHERE "isNigrani" = 1 AND "isGeotagged" = 1
            AND "nigraniCurrentStatus" = 'wip'
        )::int AS geo_wip,
        COUNT(*) FILTER (
          WHERE "isNigrani" = 1 AND "isGeotagged" = 1
            AND "nigraniCurrentStatus" = 'notStarted'
        )::int AS geo_not_started,
        COUNT(*) FILTER (
          WHERE "isNigrani" = 1 AND "isGeotagged" = 1
            AND "nigraniCurrentStatus" = 'new'
        )::int AS geo_new
      FROM "projectUnitDetails"
    `);
    console.log(
      `After (in txn): isNigrani=1=${after.rows[0].nigrani_count}, geotagged=${after.rows[0].nigrani_geo}, nonGeotagged=${after.rows[0].nigrani_non_geo}`
    );
    console.log(
      `Geotagged nigraniCurrentStatus: Completed=${after.rows[0].geo_completed}, WIP=${after.rows[0].geo_wip}, Not Started=${after.rows[0].geo_not_started}, New=${after.rows[0].geo_new}, sum=${after.rows[0].geo_completed + after.rows[0].geo_wip + after.rows[0].geo_not_started + after.rows[0].geo_new}`
    );

    if (DRY_RUN) {
      await client.query("ROLLBACK");
      console.log("\nDry run complete — transaction rolled back.");
    } else {
      await client.query("COMMIT");
      console.log("\nCommitted.");
    }
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
};

run().catch((err) => {
  console.error("Failed:", err.message);
  process.exitCode = 1;
});

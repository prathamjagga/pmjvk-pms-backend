"use strict";

/**
 * Script: migrateMotherSanction.js
 *
 * Migrates data from legacy `msdp_mother_sanction` table into the new
 * `motherSanction` table, correctly mapping:
 *   - msdp.state (integer stateCode)  → states.Id
 *   - msdp.year  (string "2025-26")   → financialYears.Id
 *
 * Safe to run multiple times — skips records whose sanctionNumber already
 * exists in motherSanction (upsert by sanctionNumber).
 *
 * Usage:
 *   node scripts/migrateMotherSanction.js
 *   node scripts/migrateMotherSanction.js --dry-run   (preview only, no writes)
 */

require("dotenv").config();
const { Pool } = require("pg");
const { v4: uuidv4 } = require("uuid");

const isDryRun = process.argv.includes("--dry-run");

const pool = new Pool({
  host:     process.env.DBHOST,
  port:     process.env.DBPORT,
  user:     process.env.DBUSERNAME,
  password: process.env.DBPASSWORD,
  database: process.env.DBNAME,
});

/** Parse DD-MM-YYYY or YYYY-MM-DD string → "YYYY-MM-DD" or null */
function parseDate(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  // DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
    const [d, m, y] = str.split("-");
    return `${y}-${m}-${d}`;
  }
  // YYYY-MM-DD already fine
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  return null;
}

/** Generate a short unique ID matching the pattern used by genrateUUI() */
function genId() {
  return uuidv4().replace(/-/g, "").slice(0, 15);
}

async function run() {
  console.log(`\n=== Mother Sanction Migration ${isDryRun ? "[DRY RUN]" : "[LIVE]"} ===\n`);

  // ── 1. Load lookup maps ────────────────────────────────────────────────────

  // States: key = trimmed integer stateCode, value = states.Id
  const statesResult = await pool.query(
    `SELECT "Id", "stateCode" FROM states`
  );
  const stateCodeToId = {};
  statesResult.rows.forEach((row) => {
    const code = parseInt(String(row.stateCode).trim(), 10);
    if (!isNaN(code)) stateCodeToId[code] = row.Id;
  });
  console.log(`Loaded ${Object.keys(stateCodeToId).length} state code → Id mappings`);

  // Financial years: key = value string e.g. "2025-26", value = financialYears.Id
  const fyResult = await pool.query(
    `SELECT "Id", value FROM "financialYears"`
  );
  const fyValueToId = {};
  fyResult.rows.forEach((row) => {
    fyValueToId[row.value] = row.Id;
  });
  console.log(`Loaded ${Object.keys(fyValueToId).length} financial year → Id mappings`);

  // ── 2. Load existing (sanctionNumber, stateId, releaseDate) to avoid true duplicates ──
  const existingResult = await pool.query(
    `SELECT "sanctionNumber", "stateId", TO_CHAR("releaseDate", 'YYYY-MM-DD') AS release_date_str FROM "motherSanction"`
  );
  // Key: "sanctionNumber|||stateId|||YYYY-MM-DD"
  const existingSanctions = new Set(
    existingResult.rows.map((r) => `${r.sanctionNumber}|||${r.stateId}|||${r.release_date_str}`)
  );
  console.log(`Existing records in motherSanction: ${existingSanctions.size}`);

  // ── 3. Fetch source data ──────────────────────────────────────────────────
  const msdpResult = await pool.query(
    `SELECT id, state, sanction_no, installment, allocated_amount,
            release_date, year, rel_type, status_release, remarks,
            mother_sanction_doc, created_at, updated_at
     FROM msdp_mother_sanction
     WHERE is_deleted = 0
     ORDER BY id ASC`
  );
  console.log(`Found ${msdpResult.rows.length} source record(s) in msdp_mother_sanction\n`);

  // ── 4. Map and insert ─────────────────────────────────────────────────────
  let inserted = 0;
  let skipped  = 0;
  let failed   = 0;

  for (const row of msdpResult.rows) {
    const stateId       = stateCodeToId[Number(row.state)];
    const financialYear = fyValueToId[row.year];
    const sanctionNum   = row.sanction_no ? String(row.sanction_no).trim() : null;
    const releaseDate   = parseDate(row.release_date);

    // ── Validation ──
    if (!stateId) {
      console.warn(`  [SKIP] msdp.id=${row.id}: No matching state for stateCode=${row.state}`);
      failed++;
      continue;
    }
    if (!financialYear) {
      console.warn(`  [SKIP] msdp.id=${row.id}: No matching financialYear for year="${row.year}"`);
      failed++;
      continue;
    }
    if (!sanctionNum) {
      console.warn(`  [SKIP] msdp.id=${row.id}: Empty sanction_no`);
      failed++;
      continue;
    }

    // ── Skip true duplicates (same sanction + same state + same date) ──
    const dupKey = `${sanctionNum}|||${stateId}|||${releaseDate}`;
    if (existingSanctions.has(dupKey)) {
      console.log(`  [DUP]  msdp.id=${row.id}: (sanction="${sanctionNum}", state=${row.state}, date=${releaseDate}) already exists`);
      skipped++;
      continue;
    }

    const newId          = genId();
    const amountAllocated = row.allocated_amount != null ? Number(row.allocated_amount) : null;

    console.log(
      `  [INSERT] msdp.id=${row.id} | state=${row.state}→${stateId} | ` +
      `fy=${row.year}→${financialYear} | sanction=${sanctionNum} | ` +
      `date=${releaseDate} | amount=${amountAllocated}`
    );

    if (!isDryRun) {
      await pool.query(
        `INSERT INTO "motherSanction"
           ("Id", "stateId", "sanctionNumber", "financialYear",
            "releaseDate", "amountAllocated", "amountRemaining",
            "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          newId,
          stateId,
          sanctionNum,
          financialYear,
          releaseDate,
          amountAllocated,
          amountAllocated,                                // amountRemaining — initialize to amountAllocated
          row.created_at || new Date(),
          row.updated_at || new Date(),
        ]
      );
      existingSanctions.add(dupKey); // prevent dupes within this run
    }

    inserted++;
  }

  console.log(`\n=== Summary ===`);
  console.log(`  Inserted : ${inserted}`);
  console.log(`  Skipped  : ${skipped} (duplicates)`);
  console.log(`  Failed   : ${failed} (unmapped state/year)`);
  if (isDryRun) console.log(`\n[DRY RUN] No changes were written to the database.`);

  pool.end();
}

run().catch((e) => {
  console.error("Migration failed:", e.message);
  pool.end();
  process.exit(1);
});

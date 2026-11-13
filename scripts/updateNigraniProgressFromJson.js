"use strict";

/**
 * Update attachments.progress for existing Nigrani rows using running-sum logic
 * from scripts/CDS_GetAllProjectsData_all.json.
 *
 * Match key (per your rule):
 *   normalize(attachments.sourceUrl) === normalize(API media URL)
 *   AND attachments.entityId === projectUnitDetails.Id
 *       where projectUnitDetails.unitCode === API UnitID
 *
 * Uses sourceUrl only (not path) — path may already be a local /uploads/... URL on prod.
 *
 * Unit-level safety: if ANY Nigrani attachment for a unit has NULL/empty sourceUrl,
 * exclude ALL attachments for that unit from updates (partial sourceUrl coverage is unsafe).
 *
 * Usage:
 *   node scripts/updateNigraniProgressFromJson.js
 *   node scripts/updateNigraniProgressFromJson.js --run
 *   node scripts/updateNigraniProgressFromJson.js --file scripts/CDS_GetAllProjectsData_all.json --run
 */

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const db = require("../models");
const {
  extractApiAttachments,
  IMAGE_ENTITY_TYPE,
  VIDEO_ENTITY_TYPE,
  AUDIO_ENTITY_TYPE,
} = require("../services/nigraniGeotagSyncService");

const args = process.argv.slice(2);
const RUN = args.includes("--run");
const fileIdx = args.indexOf("--file");
const INPUT = path.resolve(
  fileIdx >= 0 && args[fileIdx + 1]
    ? args[fileIdx + 1]
    : path.join(__dirname, "CDS_GetAllProjectsData_all.json")
);

const ENTITY_TYPES = [IMAGE_ENTITY_TYPE, VIDEO_ENTITY_TYPE, AUDIO_ENTITY_TYPE];

const normalizePath = (value) =>
  String(value || "").trim().toLowerCase().replace(/\\/g, "/");

const CHUNK = 500;

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const main = async () => {
  console.log(`Mode: ${RUN ? "APPLY" : "DRY-RUN"} | file: ${INPUT}`);

  const records = JSON.parse(fs.readFileSync(INPUT, "utf8"));
  console.log(`Loaded ${records.length} API records`);

  // Build expected map: `${entityId}|${sourceUrlKey}` → progress
  // First resolve UnitID → projectUnitDetails.Id
  const unitIds = [
    ...new Set(
      records.map((r) => String(r.UnitID ?? "").trim()).filter(Boolean)
    ),
  ];
  console.log(`Distinct UnitIDs in JSON: ${unitIds.length}`);

  const unitByCode = new Map();
  for (const batch of chunk(unitIds, CHUNK)) {
    const rows = await db.projectUnitDetails.findAll({
      attributes: ["Id", "unitCode"],
      where: { unitCode: { [Op.in]: batch } },
      raw: true,
    });
    for (const u of rows) {
      const code = String(u.unitCode ?? "").trim();
      if (!code) continue;
      if (unitByCode.has(code) && unitByCode.get(code) !== u.Id) {
        // ambiguous unitCode — skip matching for this code
        unitByCode.set(code, null);
      } else if (!unitByCode.has(code)) {
        unitByCode.set(code, u.Id);
      }
    }
  }

  let unmatchedUnits = 0;
  let ambiguousUnits = 0;
  /** @type {Map<string, string>} key = entityId|urlKey → progress */
  const expected = new Map();
  let expectedAttachmentRefs = 0;

  for (const rec of records) {
    const unitCode = String(rec.UnitID ?? "").trim();
    if (!unitCode) continue;
    if (!unitByCode.has(unitCode)) {
      unmatchedUnits += 1;
      continue;
    }
    const entityId = unitByCode.get(unitCode);
    if (entityId == null) {
      ambiguousUnits += 1;
      continue;
    }

    const atts = extractApiAttachments(rec);
    for (const att of atts) {
      const urlKey = normalizePath(att.path);
      if (!urlKey) continue;
      expectedAttachmentRefs += 1;
      const key = `${entityId}|${urlKey}`;
      // First wins (same as extractApiAttachments visit order + path dedupe)
      if (!expected.has(key)) expected.set(key, att.progress);
    }
  }

  console.log({
    expectedKeys: expected.size,
    expectedAttachmentRefs,
    unitsMissingInDb: unmatchedUnits,
    ambiguousUnitCodes: ambiguousUnits,
  });

  // Load ALL Nigrani attachments (including null sourceUrl) so we can
  // exclude whole units that have any row without sourceUrl.
  const allNigraniRows = await db.attachments.findAll({
    where: {
      entityType: { [Op.in]: ENTITY_TYPES },
      [Op.or]: [
        { sourceUrl: { [Op.iLike]: "%PMJVKNIGRANI%" } },
        { path: { [Op.iLike]: "%PMJVKNIGRANI%" } },
      ],
    },
    attributes: ["Id", "entityId", "sourceUrl", "path", "progress"],
    raw: true,
  });

  const unitsWithMissingSourceUrl = new Set();
  let rowsMissingSourceUrl = 0;
  for (const row of allNigraniRows) {
    const src = row.sourceUrl == null ? "" : String(row.sourceUrl).trim();
    if (!src) {
      rowsMissingSourceUrl += 1;
      if (row.entityId) unitsWithMissingSourceUrl.add(String(row.entityId));
    }
  }

  const eligibleRows = allNigraniRows.filter(
    (row) =>
      row.entityId &&
      !unitsWithMissingSourceUrl.has(String(row.entityId)) &&
      row.sourceUrl != null &&
      String(row.sourceUrl).trim() !== ""
  );

  const excludedUnitAttachmentCount = allNigraniRows.filter(
    (row) =>
      row.entityId && unitsWithMissingSourceUrl.has(String(row.entityId))
  ).length;

  console.log({
    allNigraniRows: allNigraniRows.length,
    rowsMissingSourceUrl,
    unitsExcludedMissingSourceUrl: unitsWithMissingSourceUrl.size,
    attachmentsOnExcludedUnits: excludedUnitAttachmentCount,
    eligibleRowsWithSourceUrl: eligibleRows.length,
  });

  let matched = 0;
  let wouldUpdate = 0;
  let alreadyCorrect = 0;
  let noJsonMatch = 0;
  const updatesByProgress = new Map(); // progress → [Ids]
  const mismatchSamples = [];
  const noMatchSamples = [];
  const excludedUnitSamples = [...unitsWithMissingSourceUrl].slice(0, 5);

  for (const row of eligibleRows) {
    const urlKey = normalizePath(row.sourceUrl);
    if (!urlKey) continue;
    const key = `${row.entityId}|${urlKey}`;
    if (!expected.has(key)) {
      noJsonMatch += 1;
      if (noMatchSamples.length < 5) {
        noMatchSamples.push({
          Id: row.Id,
          entityId: row.entityId,
          sourceUrl: String(row.sourceUrl).slice(0, 120),
          progress: row.progress,
        });
      }
      continue;
    }

    matched += 1;
    const newProgress = expected.get(key);
    const oldProgress = row.progress == null ? null : String(row.progress);
    if (oldProgress === String(newProgress)) {
      alreadyCorrect += 1;
      continue;
    }

    wouldUpdate += 1;
    if (!updatesByProgress.has(newProgress)) {
      updatesByProgress.set(newProgress, []);
    }
    updatesByProgress.get(newProgress).push(row.Id);

    if (mismatchSamples.length < 8) {
      mismatchSamples.push({
        Id: row.Id,
        entityId: row.entityId,
        oldProgress,
        newProgress,
        sourceUrl: String(row.sourceUrl).slice(0, 100),
      });
    }
  }

  // Also count JSON expected keys with no DB row (among eligible units only)
  const dbKeySet = new Set(
    eligibleRows.map((r) => `${r.entityId}|${normalizePath(r.sourceUrl)}`)
  );
  let jsonOnly = 0;
  for (const key of expected.keys()) {
    if (!dbKeySet.has(key)) jsonOnly += 1;
  }

  console.log("\n=== Summary ===");
  console.log({
    matched,
    wouldUpdate,
    alreadyCorrect,
    dbNoJsonMatch: noJsonMatch,
    jsonKeysMissingInDb: jsonOnly,
    unitsExcludedMissingSourceUrl: unitsWithMissingSourceUrl.size,
    attachmentsSkippedDueToUnitExclusion: excludedUnitAttachmentCount,
  });
  if (excludedUnitSamples.length) {
    console.log("excluded unitId samples:", excludedUnitSamples);
  }
  if (mismatchSamples.length) {
    console.log("update samples:", JSON.stringify(mismatchSamples, null, 2));
  }
  if (noMatchSamples.length) {
    console.log("db-not-in-json samples:", JSON.stringify(noMatchSamples, null, 2));
  }

  if (!RUN) {
    console.log("\nDry-run only. Re-run with --run to apply updates.");
    return;
  }

  let updated = 0;
  for (const [progress, ids] of updatesByProgress) {
    for (const batch of chunk(ids, CHUNK)) {
      const [count] = await db.attachments.update(
        { progress, updatedAt: new Date() },
        { where: { Id: { [Op.in]: batch } } }
      );
      updated += count;
    }
  }
  console.log(`Updated ${updated} attachment row(s).`);
};

main()
  .catch((err) => {
    console.error("Fatal:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.sequelize.close();
    process.exit(process.exitCode || 0);
  });

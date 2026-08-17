/**
 * One-time repair: assigns sourceUrl to attachment rows where
 *   path = /uploads/... (local file server path) but sourceUrl is NULL.
 *
 * Run on the laptop that has all files downloaded:
 *   node repairNigraniSourceUrls.js
 *
 * Safe to re-run — already-repaired rows (sourceUrl != null) are skipped.
 */
"use strict";
require("dotenv").config();

const db = require("./models");
const {
  fetchSoapPage,
  parsePageRecords,
  extractApiAttachments,
  PROJECT_ID_FIELD,
} = require("./services/nigraniGeotagSyncService");

const MAX_PAGES = parseInt(process.env.NIGRANI_SYNC_MAX_PAGES) || 500;
const { Op } = db.Sequelize;

async function run() {
  // ── Step 1: Load all orphan rows ──────────────────────────────────────────
  console.log("Loading orphan rows (local path, sourceUrl = null)...");

  const orphanRows = await db.attachments.findAll({
    where: {
      sourceUrl: null,
      [Op.and]: [
        { path: { [Op.notLike]: "http://%" } },
        { path: { [Op.notLike]: "https://%" } },
        { path: { [Op.like]: "/uploads/%" } },
      ],
    },
    attributes: ["entityId", "attachmentType", "path"],
    raw: true,
  });

  if (orphanRows.length === 0) {
    console.log("No orphan rows found — nothing to repair.");
    db.sequelize.close();
    return;
  }
  console.log(`Found ${orphanRows.length} orphan rows.\n`);

  // ── Step 2: Build lookup map: "entityId:attachmentType" → queue of paths ──
  // Each queue entry is the local path (unique) used as the WHERE key for update.
  const orphanMap = {}; // "PROJID:image" → ["/uploads/PROJ/Image/file.jpg", ...]
  for (const row of orphanRows) {
    if (!row.entityId || !row.attachmentType) continue;
    const key = `${row.entityId}:${row.attachmentType}`;
    if (!orphanMap[key]) orphanMap[key] = [];
    orphanMap[key].push(row.path);
  }

  let repaired = 0;
  let noMatchCount = 0;
  const seenUrls = new Set();

  // ── Step 3: Fetch SOAP pages, match URLs to orphan rows ───────────────────
  for (let page = 1; page <= MAX_PAGES; page++) {
    let records;
    try {
      const rawText = await fetchSoapPage(page);
      records = await parsePageRecords(rawText);
    } catch (err) {
      console.error(`Page ${page} SOAP error: ${err.message}`);
      break;
    }

    if (!records || records.length === 0) {
      console.log(`Page ${page}: empty — finished SOAP scan.`);
      break;
    }

    const updates = []; // { localPath, nigraniUrl }

    for (const record of records) {
      const projectUniqueId = record[PROJECT_ID_FIELD];
      if (!projectUniqueId) continue;

      const attachments = extractApiAttachments(record);
      for (const att of attachments) {
        if (!att.path || !att.attachmentType || seenUrls.has(att.path)) continue;
        seenUrls.add(att.path);

        const key = `${projectUniqueId}:${att.attachmentType}`;
        const queue = orphanMap[key];

        if (!queue || queue.length === 0) {
          noMatchCount++;
          continue;
        }

        // Take the next available orphan row for this entityId:type
        const localPath = queue.shift();
        updates.push({ localPath, nigraniUrl: att.path });
      }
    }

    // Batch update sourceUrl for this page's matches
    if (updates.length > 0) {
      await Promise.all(
        updates.map(({ localPath, nigraniUrl }) =>
          db.attachments.update(
            { sourceUrl: nigraniUrl },
            { where: { path: localPath } }
          )
        )
      );
      repaired += updates.length;
    }

    const remaining = Object.values(orphanMap).reduce((s, q) => s + q.length, 0);
    process.stdout.write(
      `\rPage ${page}: repaired=${repaired}  no-match=${noMatchCount}  remaining=${remaining}   `
    );

    if (remaining === 0) {
      console.log("\nAll orphan rows repaired — stopping early.");
      break;
    }
  }

  // ── Step 4: Summary ───────────────────────────────────────────────────────
  const stillOrphan = Object.values(orphanMap).reduce((s, q) => s + q.length, 0);
  console.log("\n\n=== Repair Complete ===");
  console.log(`sourceUrl assigned:    ${repaired}`);
  console.log(`SOAP URLs with no DB match: ${noMatchCount}`);
  console.log(`Still unrepaired rows: ${stillOrphan}  (file downloaded but no SOAP URL found for this project+type)`);

  db.sequelize.close();
}

run().catch((err) => {
  console.error("Fatal:", err.message || err);
  db.sequelize.close();
});

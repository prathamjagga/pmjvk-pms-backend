/**
 * Run on the laptop where files are downloaded but path in DB was NOT updated.
 * Scans uploads folder → matches files to DB rows by entityId + attachmentType
 * → updates path from Nigrani URL to local /uploads/... path.
 *
 * Run: node repairPathFromDisk.js
 * After this, run: node repairNigraniSourceUrls.js  (to set sourceUrl)
 */
"use strict";
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const db = require("./models");
const { Op } = db.Sequelize;

const FILE_SERVER_UPLOADS_ROOT = process.env.FILE_SERVER_UPLOADS_ROOT || "";

// TypeFolder (on disk) → attachmentType (as stored in DB)
const folderToType = { Image: "image", Video: "video", Audio: "audio" };

async function run() {
  if (!FILE_SERVER_UPLOADS_ROOT) {
    console.error("FILE_SERVER_UPLOADS_ROOT not set in .env — cannot scan uploads folder.");
    process.exit(1);
  }

  if (!fs.existsSync(FILE_SERVER_UPLOADS_ROOT)) {
    console.error("Uploads folder not found:", FILE_SERVER_UPLOADS_ROOT);
    process.exit(1);
  }

  // ── Step 1: Scan uploads folder ──────────────────────────────────────────
  console.log("Scanning uploads folder:", FILE_SERVER_UPLOADS_ROOT);
  const files = []; // { entityId, attachmentType, localPath }

  for (const projId of fs.readdirSync(FILE_SERVER_UPLOADS_ROOT)) {
    const projPath = path.join(FILE_SERVER_UPLOADS_ROOT, projId);
    if (!fs.statSync(projPath).isDirectory()) continue;

    for (const typeFolder of fs.readdirSync(projPath)) {
      const attType = folderToType[typeFolder];
      if (!attType) continue; // skip unknown folders
      const typePath = path.join(projPath, typeFolder);
      if (!fs.statSync(typePath).isDirectory()) continue;

      for (const fileName of fs.readdirSync(typePath)) {
        const fullPath = path.join(typePath, fileName);
        if (!fs.statSync(fullPath).isFile()) continue;
        files.push({
          entityId: projId,
          attachmentType: attType,
          localPath: `/uploads/${projId}/${typeFolder}/${fileName}`,
        });
      }
    }
  }

  console.log(`Found ${files.length} files on disk.\n`);
  if (files.length === 0) {
    console.log("No files found. Check FILE_SERVER_UPLOADS_ROOT in .env.");
    db.sequelize.close();
    return;
  }

  // ── Step 2: Group files by entityId:attachmentType ───────────────────────
  const groups = {};
  for (const f of files) {
    const key = `${f.entityId}:${f.attachmentType}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(f.localPath);
  }

  // ── Step 3: For each group, find DB rows with Nigrani URL in path ─────────
  let updated = 0;
  let noDbMatch = 0;
  let alreadyLocal = 0;
  let total = 0;

  for (const [key, localPaths] of Object.entries(groups)) {
    const [entityId, attachmentType] = key.split(":");

    // Find rows that still have Nigrani URL (http) in path and no sourceUrl set
    const dbRows = await db.attachments.findAll({
      where: {
        entityId,
        attachmentType,
        [Op.or]: [
          { path: { [Op.like]: "http://%" } },
          { path: { [Op.like]: "https://%" } },
        ],
      },
      attributes: ["path"],
      raw: true,
      limit: localPaths.length,
    });

    total += localPaths.length;

    if (dbRows.length === 0) {
      noDbMatch += localPaths.length;
      continue;
    }

    const count = Math.min(dbRows.length, localPaths.length);
    for (let i = 0; i < count; i++) {
      await db.attachments.update(
        { path: localPaths[i] },
        {
          where: {
            entityId,
            attachmentType,
            path: dbRows[i].path, // exact Nigrani URL match
          },
        }
      );
      updated++;
    }

    if (dbRows.length < localPaths.length) {
      noDbMatch += localPaths.length - dbRows.length;
    }

    process.stdout.write(`\rUpdated: ${updated}  No DB match: ${noDbMatch}  `);
  }

  // ── Step 4: Summary ───────────────────────────────────────────────────────
  console.log("\n\n=== repairPathFromDisk Complete ===");
  console.log(`Files on disk:              ${total}`);
  console.log(`DB rows updated (path→local): ${updated}`);
  console.log(`No matching DB row found:   ${noDbMatch}`);
  console.log("");
  if (updated > 0) {
    console.log("Next step: run   node repairNigraniSourceUrls.js   to set sourceUrl.");
  }

  db.sequelize.close();
}

run().catch((err) => {
  console.error("Fatal:", err.message || err);
  db.sequelize.close();
});

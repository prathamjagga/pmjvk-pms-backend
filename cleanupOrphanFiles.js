/**
 * cleanupOrphanFiles.js
 *
 * Scans FILE_SERVER_UPLOADS_ROOT and deletes any file that is not
 * referenced by an attachments row in the DB (orphaned files).
 *
 * Usage:
 *   node cleanupOrphanFiles.js          -- dry run (shows what would be deleted)
 *   node cleanupOrphanFiles.js --delete  -- actually deletes orphan files
 */

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const db = require("./models");

const DRY_RUN = !process.argv.includes("--delete");
const UPLOADS_ROOT = process.env.FILE_SERVER_UPLOADS_ROOT || "";

if (!UPLOADS_ROOT) {
  console.error("FILE_SERVER_UPLOADS_ROOT not set in .env");
  process.exit(1);
}

if (!fs.existsSync(UPLOADS_ROOT)) {
  console.error(`Uploads folder not found: ${UPLOADS_ROOT}`);
  process.exit(1);
}

const scanFiles = (dir, results = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanFiles(fullPath, results);
    } else {
      results.push(fullPath);
    }
  }
  return results;
};

const toDbPath = (fullPath) => {
  // Convert C:\pms-fileserver-ms\uploads\PROJ\Image\file.jpg
  // → /uploads/PROJ/Image/file.jpg
  const relative = fullPath
    .replace(UPLOADS_ROOT, "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  return "/uploads/" + relative;
};

const main = async () => {
  await db.sequelize.authenticate();
  console.log("DB connected\n");

  console.log(`Mode: ${DRY_RUN ? "DRY RUN (pass --delete to actually delete)" : "DELETE"}`);
  console.log(`Uploads root: ${UPLOADS_ROOT}\n`);

  // Step 1: load all DB paths
  console.log("Loading DB attachment paths...");
  const rows = await db.attachments.findAll({
    attributes: ["path"],
    raw: true,
  });

  const dbPaths = new Set(
    rows
      .map((r) => (r.path || "").trim().replace(/\\/g, "/"))
      .filter((p) => p.startsWith("/uploads/"))
  );
  console.log(`DB has ${dbPaths.size} local attachment paths\n`);

  // Step 2: scan disk
  console.log("Scanning uploads folder...");
  const allFiles = scanFiles(UPLOADS_ROOT);
  console.log(`Found ${allFiles.length} files on disk\n`);

  // Step 3: find orphans
  const orphans = allFiles.filter((f) => {
    const dbPath = toDbPath(f);
    return !dbPaths.has(dbPath);
  });

  console.log(`Orphan files (not in DB): ${orphans.length}`);

  if (orphans.length === 0) {
    console.log("Nothing to clean up.");
    process.exit(0);
  }

  // Show sample
  console.log("\nSample orphans (first 10):");
  orphans.slice(0, 10).forEach((f) => console.log(" ", f));
  if (orphans.length > 10) console.log(`  ... and ${orphans.length - 10} more`);

  // Calculate size
  let totalBytes = 0;
  for (const f of orphans) {
    try { totalBytes += fs.statSync(f).size; } catch {}
  }
  const totalMB = (totalBytes / 1024 / 1024).toFixed(1);
  console.log(`\nTotal orphan size: ${totalMB} MB`);

  if (DRY_RUN) {
    console.log("\nDry run — no files deleted. Run with --delete to remove them.");
    process.exit(0);
  }

  // Step 4: delete
  console.log("\nDeleting orphan files...");
  let deleted = 0;
  let failed = 0;
  for (const f of orphans) {
    try {
      fs.unlinkSync(f);
      deleted++;
    } catch (err) {
      console.error(`Failed to delete ${f}: ${err.message}`);
      failed++;
    }
  }

  console.log(`\nDone. Deleted: ${deleted}, Failed: ${failed}`);
  process.exit(0);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

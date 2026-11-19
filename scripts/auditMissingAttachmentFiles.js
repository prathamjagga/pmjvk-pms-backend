"use strict";

require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Op } = require("sequelize");
const db = require("../models");
const { storedFileExists, uploadFile } = require("../utils/fileServerClient");
const {
  downloadAndStoreAttachment,
  runWithConcurrency,
} = require("../services/nigraniGeotagSyncService");

/**
 * Finds unit media rows (image / video / audio) whose `path` is a local
 * /uploads/... path but whose file is NOT on the file server (the UI shows the
 * icon because the path comes back, but the file 404s).
 *
 * Usage:
 *   node scripts/auditMissingAttachmentFiles.js                       (audit all, read-only)
 *   node scripts/auditMissingAttachmentFiles.js --project <uniqueId>  (audit one project)
 *   node scripts/auditMissingAttachmentFiles.js --repair              (re-download missing files
 *                                                                      that have a sourceUrl, update path)
 * Writes a CSV report to scripts/output/missing-attachment-files-<timestamp>.csv
 */

const MEDIA_ENTITY_TYPES = [
  "PROJECT_UNIT",
  "PROJECT_UNIT_IMAGE",
  "PROJECT_UNIT_VIDEO",
  "PROJECT_UNIT_AUDIO",
  "image",
];
const CONCURRENCY = Number(process.env.AUDIT_CONCURRENCY || 10);

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
};
const REPAIR = process.argv.includes("--repair");
const PROJECT_UNIQUE_ID = argValue("--project");

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const run = async () => {
  if (!process.env.FILE_SERVER_URL && !process.env.FILE_FETCH_URL) {
    throw new Error("FILE_SERVER_URL / FILE_FETCH_URL is not set — cannot reach the file server");
  }

  // Resolve units (optionally limited to one project) → projectUniqueId.
  let projectFilter = {};
  if (PROJECT_UNIQUE_ID) {
    const project = await db.projects.findOne({
      where: { projectUniqueId: PROJECT_UNIQUE_ID },
      attributes: ["Id"],
      raw: true,
    });
    if (!project) throw new Error(`Project ${PROJECT_UNIQUE_ID} not found`);
    projectFilter = { projectId: project.Id };
  }

  const units = await db.projectUnitDetails.findAll({
    where: projectFilter,
    attributes: ["Id", "projectId"],
    raw: true,
  });
  const projects = await db.projects.findAll({
    where: { Id: { [Op.in]: [...new Set(units.map((u) => u.projectId))] } },
    attributes: ["Id", "projectUniqueId"],
    raw: true,
  });
  const uniqueIdByProjectId = new Map(projects.map((p) => [p.Id, p.projectUniqueId]));
  const uniqueIdByUnitId = new Map(
    units.map((u) => [u.Id, uniqueIdByProjectId.get(u.projectId)])
  );

  const where = {
    entityType: { [Op.in]: MEDIA_ENTITY_TYPES },
    path: { [Op.like]: "%uploads/%" },
  };
  if (PROJECT_UNIQUE_ID) where.entityId = { [Op.in]: units.map((u) => u.Id) };

  const rows = await db.attachments.findAll({
    where,
    attributes: ["Id", "entityId", "entityType", "attachmentType", "path", "sourceUrl", "createdAt"],
    order: [["Id", "ASC"]],
    raw: true,
  });
  console.log(`Checking ${rows.length} local-path media rows against the file server...`);

  const missing = [];
  let checked = 0;
  let checkErrors = 0;

  await runWithConcurrency(rows, CONCURRENCY, async (row) => {
    try {
      if (!(await storedFileExists(row.path))) missing.push(row);
    } catch (err) {
      checkErrors += 1;
      row.checkError = err.message;
      missing.push(row); // could not verify → report it
    }
    checked += 1;
    if (checked % 1000 === 0) console.log(`  progress: ${checked}/${rows.length}, missing ${missing.length}`);
  });

  // Optional repair: re-download from the original Nigrani URL.
  let repaired = 0;
  let repairFailed = 0;
  if (REPAIR) {
    const repairable = missing.filter((r) => r.sourceUrl && !r.checkError);
    console.log(`\nRepairing ${repairable.length} rows that have a sourceUrl...`);
    await runWithConcurrency(repairable, 5, async (row) => {
      const projectUniqueId = uniqueIdByUnitId.get(row.entityId);
      if (!projectUniqueId) {
        row.repair = "no project";
        repairFailed += 1;
        return;
      }
      const { path: newPath, error } = await downloadAndStoreAttachment({
        url: row.sourceUrl,
        projectUniqueId,
        attachmentType: row.attachmentType || "image",
      });
      if (newPath) {
        await db.attachments.update({ path: newPath }, { where: { Id: row.Id } });
        row.repair = `ok → ${newPath}`;
        repaired += 1;
      } else {
        row.repair = `failed: ${error}`;
        repairFailed += 1;
      }
    });
  }

  // Report.
  const outDir = path.join(__dirname, "output");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(
    outDir,
    `missing-attachment-files-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`
  );
  const header = ["attachmentId", "projectUniqueId", "unitId", "entityType", "attachmentType", "path", "sourceUrl", "createdAt", "checkError", "repair"];
  const lines = [header.join(",")];
  for (const r of missing) {
    lines.push(
      [r.Id, uniqueIdByUnitId.get(r.entityId), r.entityId, r.entityType, r.attachmentType, r.path, r.sourceUrl, r.createdAt?.toISOString?.() ?? r.createdAt, r.checkError, r.repair]
        .map(csvCell)
        .join(",")
    );
  }
  const csvContent = lines.join("\n");
  fs.writeFileSync(outFile, csvContent);

  // Also upload the report to the file server → /uploads/csv/<generated-name>.csv
  let uploadedPath = null;
  try {
    uploadedPath = await uploadFile(
      {
        buffer: Buffer.from(csvContent, "utf8"),
        originalname: path.basename(outFile),
        mimetype: "text/csv",
        fieldname: "file",
      },
      { location: "csv" }
    );
  } catch (err) {
    console.error(`\nCould not upload CSV to file server: ${err.message} (local copy is still saved)`);
  }

  // Summary.
  const byType = {};
  const byProject = {};
  for (const r of missing) {
    const t = `${r.entityType}/${r.attachmentType}`;
    byType[t] = (byType[t] || 0) + 1;
    const p = uniqueIdByUnitId.get(r.entityId) || "(unit not found)";
    byProject[p] = (byProject[p] || 0) + 1;
  }

  console.log(`\nChecked              : ${rows.length}`);
  console.log(`Missing on server    : ${missing.length}`);
  console.log(`  with sourceUrl     : ${missing.filter((r) => r.sourceUrl).length} (re-downloadable)`);
  console.log(`  without sourceUrl  : ${missing.filter((r) => !r.sourceUrl).length} (mobile uploads / legacy — file is lost unless recovered from another disk)`);
  console.log(`Check errors         : ${checkErrors} (file server unreachable / non-404 error)`);
  console.log("By type:", byType);
  console.log(`Projects affected    : ${Object.keys(byProject).length}`);
  console.log(
    "Top projects:",
    Object.entries(byProject).sort((a, b) => b[1] - a[1]).slice(0, 15)
  );
  if (REPAIR) console.log(`Repaired: ${repaired}, repair failed: ${repairFailed}`);
  console.log(`\nReport (local): ${outFile}`);
  if (uploadedPath) {
    console.log(`Report (file server): ${uploadedPath}`);
    console.log(`Download via API: https://<api-host>/api/v1/pms${uploadedPath}  (or https://<api-host>${uploadedPath})`);
  }
};

run()
  .catch((err) => {
    console.error("Fatal error:", err.message);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());

"use strict";

require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");
const {
  downloadAndStoreAttachment,
  runWithConcurrency,
  IMAGE_ENTITY_TYPE,
  VIDEO_ENTITY_TYPE,
  AUDIO_ENTITY_TYPE,
} = require("../services/nigraniGeotagSyncService");

const CONCURRENCY = Number(process.env.NIGRANI_BACKFILL_CONCURRENCY || 5);

/**
 * Nigrani-sourced attachments whose `path` is still a remote URL (starts
 * with http:// or https://) were never actually downloaded — either created
 * while downloading was disabled (storage constraints), or from before the
 * download feature / sourceUrl column existed at all (legacy rows, where
 * `sourceUrl` was never populated). Matching on `path` itself (rather than
 * requiring sourceUrl to be set) catches both cases. This downloads each one
 * into uploads/{projectUniqueId}/{Image|Audio|Video}/ and updates `path` to
 * the local file (backfilling `sourceUrl` too if it was never set), leaving
 * every other column untouched. New/unrelated attachments are never touched.
 *
 * Usage:
 *   node scripts/backfillNigraniAttachmentFiles.js                    (dry run, no writes)
 *   node scripts/backfillNigraniAttachmentFiles.js --run --limit 3    (small trial: first 3 rows)
 *   node scripts/backfillNigraniAttachmentFiles.js --run              (downloads + applies ALL)
 * Needs FILE_SERVER_URL (file-server microservice running). Safe to re-run — rows
 * that were downloaded no longer have a remote path and are skipped.
 */
const limitIdx = process.argv.indexOf("--limit");
const LIMIT = limitIdx >= 0 ? Number(process.argv[limitIdx + 1]) || 0 : 0;

const run = async (isDryRun) => {
  console.log(`Mode: ${isDryRun ? "DRY-RUN (no downloads/writes)" : "LIVE (downloads + DB writes)"}\n`);

  if (!isDryRun && !process.env.FILE_SERVER_URL) {
    throw new Error("FILE_SERVER_URL is not set — start the file-server microservice and set it in .env");
  }

  const sampleErrors = new Set();
  let notYetDownloaded = await db.attachments.findAll({
    where: {
      entityType: { [Op.in]: [IMAGE_ENTITY_TYPE, VIDEO_ENTITY_TYPE, AUDIO_ENTITY_TYPE] },
      [Op.or]: [
        { path: { [Op.like]: "http://%" } },
        { path: { [Op.like]: "https://%" } },
      ],
    },
    attributes: ["Id", "entityId", "attachmentType", "path", "sourceUrl"],
    order: [["Id", "ASC"]],
    raw: true,
  });
  if (LIMIT > 0) notYetDownloaded = notYetDownloaded.slice(0, LIMIT);

  const missingSourceUrl = notYetDownloaded.filter((row) => !row.sourceUrl).length;

  console.log(`Not yet downloaded (path is still a remote URL): ${notYetDownloaded.length}`);
  console.log(`  of which sourceUrl was never set (legacy rows): ${missingSourceUrl}`);

  if (isDryRun) {
    console.log("\nDry run only — no downloads or writes. Re-run with --run to apply.");
    return;
  }

  if (notYetDownloaded.length === 0) {
    console.log("\nNothing to backfill.");
    return;
  }

  const unitIds = [...new Set(notYetDownloaded.map((row) => row.entityId))];
  const units = await db.projectUnitDetails.findAll({
    where: { Id: { [Op.in]: unitIds } },
    attributes: ["Id", "projectId"],
    raw: true,
  });
  const projectIds = [...new Set(units.map((u) => u.projectId))];
  const projects = await db.projects.findAll({
    where: { Id: { [Op.in]: projectIds } },
    attributes: ["Id", "projectUniqueId"],
    raw: true,
  });
  const projectUniqueIdByProjectId = new Map(
    projects.map((p) => [p.Id, p.projectUniqueId])
  );
  const projectUniqueIdByUnitId = new Map(
    units.map((u) => [u.Id, projectUniqueIdByProjectId.get(u.projectId)])
  );

  let downloaded = 0;
  let failed = 0;
  let skippedNoProject = 0;

  await runWithConcurrency(notYetDownloaded, CONCURRENCY, async (row) => {
    const projectUniqueId = projectUniqueIdByUnitId.get(row.entityId);
    if (!projectUniqueId) {
      skippedNoProject += 1;
      return;
    }

    const remoteUrl = row.sourceUrl || row.path;
    // downloadAndStoreAttachment resolves to { path, error } — never the bare path.
    const { path: localPath, error: dlErr } = await downloadAndStoreAttachment({
      url: remoteUrl,
      projectUniqueId,
      attachmentType: row.attachmentType,
    });

    if (localPath) {
      await db.attachments.update(
        { path: localPath, sourceUrl: remoteUrl },
        { where: { Id: row.Id } }
      );
      downloaded += 1;
    } else {
      failed += 1;
      if (dlErr && sampleErrors.size < 5) {
        sampleErrors.add(String(dlErr).replace(/\d{4,}/g, "<n>"));
      }
    }

    const done = downloaded + failed + skippedNoProject;
    if (done % 500 === 0) {
      console.log(`  progress: ${done}/${notYetDownloaded.length} (ok ${downloaded}, failed ${failed})`);
    }
  });

  console.log(`\nDownloaded & path updated : ${downloaded}`);
  console.log(`Failed (kept remote URL)  : ${failed}`);
  if (sampleErrors.size > 0) {
    console.log("Sample errors:");
    for (const msg of sampleErrors) console.log(`  - ${msg}`);
  }
  console.log(`Skipped (no resolvable project): ${skippedNoProject}`);
};

(async () => {
  const isDryRun = !process.argv.includes("--run");
  await run(isDryRun);
})()
  .catch((err) => {
    console.error("Fatal error:", err.message);
    process.exit(1);
  })
  .finally(async () => {
    await db.sequelize.close();
  });

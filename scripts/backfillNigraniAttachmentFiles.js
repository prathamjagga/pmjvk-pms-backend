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
 * Nigrani-sourced attachments (sourceUrl set) whose `path` still equals the
 * remote URL were never actually downloaded — either created while
 * downloading was disabled (storage constraints), or from before the
 * download feature existed. This downloads each one into
 * uploads/{projectUniqueId}/{Image|Audio|Video}/ and updates `path` to the
 * local file, leaving every other column (sourceUrl, createdAt, etc.)
 * untouched. New/unrelated attachments are never touched by this script.
 *
 * Usage:
 *   node scripts/backfillNigraniAttachmentFiles.js            (dry run, no writes)
 *   node scripts/backfillNigraniAttachmentFiles.js --run       (downloads + applies)
 */
const run = async (isDryRun) => {
  console.log(`Mode: ${isDryRun ? "DRY-RUN (no downloads/writes)" : "LIVE (downloads + DB writes)"}\n`);

  const pending = await db.attachments.findAll({
    where: {
      entityType: { [Op.in]: [IMAGE_ENTITY_TYPE, VIDEO_ENTITY_TYPE, AUDIO_ENTITY_TYPE] },
      sourceUrl: { [Op.ne]: null },
    },
    attributes: ["Id", "entityId", "attachmentType", "path", "sourceUrl"],
    raw: true,
  });

  const notYetDownloaded = pending.filter((row) => row.path === row.sourceUrl);

  console.log(`Attachments with sourceUrl set   : ${pending.length}`);
  console.log(`Not yet downloaded (path === sourceUrl): ${notYetDownloaded.length}`);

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

    const localPath = await downloadAndStoreAttachment({
      url: row.sourceUrl,
      projectUniqueId,
      attachmentType: row.attachmentType,
    });

    if (localPath) {
      await db.attachments.update({ path: localPath }, { where: { Id: row.Id } });
      downloaded += 1;
    } else {
      failed += 1;
    }
  });

  console.log(`\nDownloaded & path updated : ${downloaded}`);
  console.log(`Failed (kept remote URL)  : ${failed}`);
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

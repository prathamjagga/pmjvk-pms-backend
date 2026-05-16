require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");

const run = async () => {
  const transaction = await db.sequelize.transaction();

  try {
    const unitDetails = await db.projectUnitDetails.findAll({
      where: {
        blockId: { [Op.ne]: null },
      },
      attributes: ["projectId", "blockId"],
      order: [
        ["projectId", "ASC"],
        ["Id", "ASC"],
      ],
      transaction,
    });

    const projectBlockMap = new Map();

    for (const row of unitDetails) {
      if (!row.blockId || projectBlockMap.has(row.projectId)) {
        continue;
      }
      projectBlockMap.set(row.projectId, row.blockId);
    }

    let projectsUpdated = 0;
    let projectsSkipped = 0;

    for (const [projectId, blockId] of projectBlockMap) {
      const [affectedCount] = await db.projects.update(
        { blockId },
        { where: { Id: projectId }, transaction }
      );

      if (affectedCount > 0) {
        projectsUpdated += affectedCount;
        console.log(`Updated project ${projectId} → blockId ${blockId}`);
      } else {
        projectsSkipped += 1;
        console.log(`Skipped project ${projectId} (not found in projects table)`);
      }
    }

    await transaction.commit();

    console.log(`\nUnit detail rows with blockId: ${unitDetails.length}`);
    console.log(`Distinct projects to update: ${projectBlockMap.size}`);
    console.log(`Projects updated: ${projectsUpdated}`);
    console.log(`Projects skipped (missing): ${projectsSkipped}`);
  } catch (error) {
    await transaction.rollback();
    console.error("Failed to backfill project blockIds:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();

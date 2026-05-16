require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");

const ASPIRATIONAL_BLOCKS_PER_STATE = 3;

const run = async () => {
  const transaction = await db.sequelize.transaction();

  try {
    const blocks = await db.blocks.findAll({
      include: [
        {
          model: db.districts,
          as: "district",
          required: true,
          attributes: ["Id", "name", "stateId"],
          include: [
            {
              model: db.states,
              as: "state",
              required: true,
              attributes: ["Id", "name"],
            },
          ],
        },
      ],
      order: [["name", "ASC"]],
      transaction,
    });

    const blocksByState = new Map();

    for (const block of blocks) {
      const stateId = block.district.stateId;
      if (!blocksByState.has(stateId)) {
        blocksByState.set(stateId, {
          stateName: block.district.state.name,
          blocks: [],
        });
      }
      blocksByState.get(stateId).blocks.push(block);
    }

    const aspirationalBlockIds = [];

    for (const [, { stateName, blocks: stateBlocks }] of blocksByState) {
      const selected = stateBlocks.slice(0, ASPIRATIONAL_BLOCKS_PER_STATE);
      aspirationalBlockIds.push(...selected.map((b) => b.Id));

      console.log(
        `${stateName}: marked ${selected.length} block(s) — ${selected.map((b) => b.name).join(", ") || "(none)"}`
      );
    }

    await db.blocks.update(
      { isAspirationalBlock: false },
      { where: {}, transaction }
    );

    if (aspirationalBlockIds.length > 0) {
      await db.blocks.update(
        { isAspirationalBlock: true },
        { where: { Id: { [Op.in]: aspirationalBlockIds } }, transaction }
      );
    }

    await transaction.commit();

    console.log(`\nProcessed states: ${blocksByState.size}`);
    console.log(`Total blocks fetched: ${blocks.length}`);
    console.log(`Marked aspirational: ${aspirationalBlockIds.length}`);
  } catch (error) {
    await transaction.rollback();
    console.error("Failed to mark aspirational blocks:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();

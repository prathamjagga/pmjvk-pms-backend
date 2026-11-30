"use strict";

const MATCHES = require("./20261125160000-additional-abp-block-matches.json");

const normalizeName = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en");

const normalizeCode = (value) =>
  String(value || "")
    .trim()
    .replace(/\.0$/, "");

const identity = (block) =>
  [
    normalizeName(block.name),
    normalizeCode(block.blockCode),
    normalizeCode(block.districtCode),
    normalizeCode(block.stateCode),
  ].join("|");

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const blocksTable = await queryInterface.describeTable("blocks", {
        transaction,
      });
      if (!blocksTable.isABP) {
        throw new Error(
          "blocks.isABP is missing; run the schema migration first"
        );
      }

      const blocks = await queryInterface.select(null, "blocks", {
        attributes: [
          "Id",
          "name",
          "blockCode",
          "districtCode",
          "districtId",
        ],
        transaction,
      });
      const districts = await queryInterface.select(null, "districts", {
        attributes: ["Id", "stateId"],
        transaction,
      });
      const states = await queryInterface.select(null, "states", {
        attributes: ["Id", "stateCode"],
        transaction,
      });
      const districtsById = new Map(
        districts.map((district) => [String(district.Id), district])
      );
      const statesById = new Map(
        states.map((state) => [String(state.Id), state])
      );
      const blocksWithStateCode = blocks.map((block) => {
        const district = districtsById.get(String(block.districtId));
        const state = district && statesById.get(String(district.stateId));
        return { ...block, stateCode: state && state.stateCode };
      });

      const wanted = new Set(MATCHES.map(identity));
      if (wanted.size !== MATCHES.length) {
        throw new Error("Duplicate block selectors in additional ABP data");
      }
      const matched = new Map();
      for (const block of blocksWithStateCode) {
        const key = identity(block);
        if (!wanted.has(key)) continue;
        if (!matched.has(key)) matched.set(key, []);
        matched.get(key).push(block.Id);
      }

      const missing = [...wanted].filter((key) => !matched.has(key));
      if (missing.length) {
        throw new Error(
          `Could not match ${missing.length} additional ABP block(s): ${missing
            .slice(0, 10)
            .join(", ")}`
        );
      }
      const blockIds = [...matched.values()].flat();

      await queryInterface.bulkUpdate(
        "blocks",
        { isABP: 1 },
        { Id: { [Sequelize.Op.in]: blockIds } },
        { transaction }
      );

      const updatedBlocks = await queryInterface.select(null, "blocks", {
        attributes: ["Id", "isABP"],
        where: { Id: { [Sequelize.Op.in]: blockIds } },
        transaction,
      });
      if (
        updatedBlocks.length !== blockIds.length ||
        updatedBlocks.some((block) => Number(block.isABP) !== 1)
      ) {
        throw new Error("Additional ABP block flag verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error("Additional ABP block flag data is intentionally irreversible");
  },
};

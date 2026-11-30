"use strict";

const MATCHES = require("./20261125113000-location-program-flag-matches.json");

const normalizeName = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en");

const normalizeCode = (value) =>
  String(value || "")
    .trim()
    .replace(/\.0$/, "");

const identity = (name, code, districtCode, stateCode) =>
  [
    normalizeName(name),
    normalizeCode(code),
    normalizeCode(districtCode),
    normalizeCode(stateCode),
  ].join("|");

const findMatchedIds = (rows, selectors, getIdentity, label) => {
  const wanted = new Set(selectors.map(getIdentity));
  if (wanted.size !== selectors.length) {
    throw new Error(`Duplicate ${label} selectors in location flag data`);
  }

  const matched = new Map();
  for (const row of rows) {
    const key = getIdentity(row);
    if (!wanted.has(key)) continue;
    if (matched.has(key)) {
      throw new Error(`Multiple table rows match ${label} selector: ${key}`);
    }
    matched.set(key, row.Id);
  }

  const missing = [...wanted].filter((key) => !matched.has(key));
  if (missing.length) {
    throw new Error(
      `Could not match ${missing.length} ${label} record(s): ${missing
        .slice(0, 10)
        .join(", ")}`
    );
  }

  return [...matched.values()];
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const blocksTable = await queryInterface.describeTable("blocks", {
        transaction,
      });
      const districtsTable = await queryInterface.describeTable("districts", {
        transaction,
      });
      if (
        !blocksTable.isABP ||
        !districtsTable.isADP ||
        !districtsTable.isPMDDKY
      ) {
        throw new Error(
          "Location program flag columns are missing; run the schema migration first"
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
        attributes: ["Id", "name", "districtCode", "stateId"],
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
      const districtsWithStateCode = districts.map((district) => {
        const state = statesById.get(String(district.stateId));
        return { ...district, stateCode: state && state.stateCode };
      });

      const blockIds = findMatchedIds(
        blocksWithStateCode,
        MATCHES.blocks,
        (block) =>
          identity(
            block.name,
            block.blockCode,
            block.districtCode,
            block.stateCode
          ),
        "block"
      );
      const districtIds = findMatchedIds(
        districtsWithStateCode,
        MATCHES.districts,
        (district) =>
          identity(
            district.name,
            district.districtCode,
            "",
            district.stateCode
          ),
        "district"
      );

      await queryInterface.bulkUpdate(
        "blocks",
        { isABP: 1 },
        { Id: { [Sequelize.Op.in]: blockIds } },
        { transaction }
      );
      await queryInterface.bulkUpdate(
        "districts",
        { isADP: 1, isPMDDKY: 1 },
        { Id: { [Sequelize.Op.in]: districtIds } },
        { transaction }
      );

      const updatedBlocks = await queryInterface.select(null, "blocks", {
        attributes: ["Id", "isABP"],
        where: { Id: { [Sequelize.Op.in]: blockIds } },
        transaction,
      });
      const updatedDistricts = await queryInterface.select(
        null,
        "districts",
        {
          attributes: ["Id", "isADP", "isPMDDKY"],
          where: { Id: { [Sequelize.Op.in]: districtIds } },
          transaction,
        }
      );
      if (
        updatedBlocks.length !== blockIds.length ||
        updatedBlocks.some((block) => Number(block.isABP) !== 1)
      ) {
        throw new Error("Block flag verification failed");
      }
      if (
        updatedDistricts.length !== districtIds.length ||
        updatedDistricts.some(
          (district) =>
            Number(district.isADP) !== 1 ||
            Number(district.isPMDDKY) !== 1
        )
      ) {
        throw new Error("District flag verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "Location program flag data is intentionally irreversible"
    );
  },
};

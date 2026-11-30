"use strict";

const MATCHES = require("./20261125155000-additional-district-program-flag-matches.json");

const normalizeName = (value) =>
  String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en");

const normalizeCode = (value) =>
  String(value || "")
    .trim()
    .replace(/\.0$/, "");

const identity = (district) =>
  [
    normalizeName(district.name),
    normalizeCode(district.districtCode),
    normalizeCode(district.stateCode),
  ].join("|");

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const districtsTable = await queryInterface.describeTable("districts", {
        transaction,
      });
      if (!districtsTable.isADP || !districtsTable.isPMDDKY) {
        throw new Error(
          "District program flag columns are missing; run the schema migration first"
        );
      }

      const districts = await queryInterface.select(null, "districts", {
        attributes: ["Id", "name", "districtCode", "stateId"],
        transaction,
      });
      const states = await queryInterface.select(null, "states", {
        attributes: ["Id", "stateCode"],
        transaction,
      });
      const statesById = new Map(
        states.map((state) => [String(state.Id), state])
      );
      const districtsWithStateCode = districts.map((district) => {
        const state = statesById.get(String(district.stateId));
        return { ...district, stateCode: state && state.stateCode };
      });

      const wanted = new Set(MATCHES.map(identity));
      if (wanted.size !== MATCHES.length) {
        throw new Error("Duplicate district selectors in additional flag data");
      }
      const matched = new Map();
      for (const district of districtsWithStateCode) {
        const key = identity(district);
        if (!wanted.has(key)) continue;
        if (matched.has(key)) {
          throw new Error(`Multiple table rows match district selector: ${key}`);
        }
        matched.set(key, district.Id);
      }

      const missing = [...wanted].filter((key) => !matched.has(key));
      if (missing.length) {
        throw new Error(
          `Could not match ${missing.length} additional district(s): ${missing
            .slice(0, 10)
            .join(", ")}`
        );
      }
      const districtIds = [...matched.values()];

      await queryInterface.bulkUpdate(
        "districts",
        { isADP: 1, isPMDDKY: 1 },
        { Id: { [Sequelize.Op.in]: districtIds } },
        { transaction }
      );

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
        updatedDistricts.length !== districtIds.length ||
        updatedDistricts.some(
          (district) =>
            Number(district.isADP) !== 1 ||
            Number(district.isPMDDKY) !== 1
        )
      ) {
        throw new Error("Additional district flag verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "Additional district program flag data is intentionally irreversible"
    );
  },
};

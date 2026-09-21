"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

const MAJOR_INITIATIVE_TYPES = [
  "BDP",
  "PMO Monitored",
  "100 Days",
  "Big Ticket Projects",
  "Foundation Stone",
];

module.exports = {
  async up(queryInterface) {
    const [existing] = await queryInterface.sequelize.query(
      `SELECT name FROM "majorInitiativeTypes" WHERE name IN (:names)`,
      { replacements: { names: MAJOR_INITIATIVE_TYPES } }
    );

    const existingNames = new Set(existing.map((row) => row.name));
    const toInsert = MAJOR_INITIATIVE_TYPES.filter(
      (name) => !existingNames.has(name)
    ).map((name) => ({ Id: genrateUUI(), name }));

    if (toInsert.length === 0) return;

    await queryInterface.bulkInsert("majorInitiativeTypes", toInsert);
  },

  async down(queryInterface) {
    // Only remove types introduced by this migration (not the original seed).
    await queryInterface.bulkDelete("majorInitiativeTypes", {
      name: ["Big Ticket Projects", "Foundation Stone"],
    });
  },
};

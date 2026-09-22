"use strict";

const TABLES = ["cfiReturns", "cgoCentralRelease", "interestRemit"];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const table of TABLES) {
      const cols = await queryInterface.describeTable(table);
      if (cols.cgoId) continue;

      // Add the column WITHOUT the inline `references` option — Sequelize's
      // addColumn can emit the FK's referenced-column identifier unquoted,
      // and since cgos' PK is the quoted, mixed-case "Id" (confirmed via
      // cgos_pkey PRIMARY KEY ("Id")), an unquoted `id` doesn't match it,
      // producing: "there is no unique constraint matching given keys for
      // referenced table \"cgos\"".
      await queryInterface.addColumn(table, "cgoId", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });

      // Add the FK constraint separately, with explicit quoting on both
      // sides, so Postgres matches it against the real "Id" column exactly.
      await queryInterface.sequelize.query(`
        ALTER TABLE "${table}"
        ADD CONSTRAINT "${table}_cgoId_fkey"
        FOREIGN KEY ("cgoId")
        REFERENCES "cgos" ("Id")
        ON UPDATE CASCADE
        ON DELETE SET NULL;
      `);
    }
  },

  async down(queryInterface) {
    for (const table of TABLES) {
      const cols = await queryInterface.describeTable(table);
      if (cols.cgoId) {
        await queryInterface.removeColumn(table, "cgoId");
      }
    }
  },
};
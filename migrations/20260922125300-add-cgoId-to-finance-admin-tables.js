"use strict";

const TABLES = ["cfiReturns", "cgoCentralRelease", "interestRemit"];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const table of TABLES) {
      const cols = await queryInterface.describeTable(table);
      if (cols.cgoId) continue;

      await queryInterface.addColumn(table, "cgoId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "cgos",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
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

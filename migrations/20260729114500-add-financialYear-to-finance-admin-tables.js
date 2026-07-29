"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = ["cfiReturns", "cgoCentralRelease", "interestRemit"];

    for (const tableName of tables) {
      const cols = await queryInterface.describeTable(tableName);
      if (!cols.financialYear) {
        await queryInterface.addColumn(tableName, "financialYear", {
          type: Sequelize.STRING(15),
          allowNull: true,
        });
      }
    }
  },

  async down(queryInterface) {
    const tables = ["cfiReturns", "cgoCentralRelease", "interestRemit"];

    for (const tableName of tables) {
      const cols = await queryInterface.describeTable(tableName);
      if (cols.financialYear) {
        await queryInterface.removeColumn(tableName, "financialYear");
      }
    }
  },
};

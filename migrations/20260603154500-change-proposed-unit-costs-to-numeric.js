"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projectUnitDetails");
    const columns = [
      "proposedUnitCostByState",
      "proposedUnitCostByPmu",
      "proposedUnitCostBySc",
      "proposedUnitCostByMoma",
    ];

    for (const column of columns) {
      if (tableInfo[column]) {
        await queryInterface.changeColumn("projectUnitDetails", column, {
          type: Sequelize.DECIMAL(20, 2),
          allowNull: true,
        });
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projectUnitDetails");
    const columns = [
      "proposedUnitCostByState",
      "proposedUnitCostByPmu",
      "proposedUnitCostBySc",
      "proposedUnitCostByMoma",
    ];

    for (const column of columns) {
      if (tableInfo[column]) {
        await queryInterface.changeColumn("projectUnitDetails", column, {
          type: Sequelize.DECIMAL(12, 2),
          allowNull: true,
        });
      }
    }
  },
};

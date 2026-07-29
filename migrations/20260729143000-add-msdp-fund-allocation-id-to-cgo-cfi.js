"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const tableName of ["cgoCentralRelease", "cfiReturns"]) {
      const cols = await queryInterface.describeTable(tableName);
      if (!cols.msdp_fund_allocation_id) {
        await queryInterface.addColumn(tableName, "msdp_fund_allocation_id", {
          type: Sequelize.INTEGER,
          allowNull: true,
        });
      }
    }
  },

  async down(queryInterface) {
    for (const tableName of ["cgoCentralRelease", "cfiReturns"]) {
      const cols = await queryInterface.describeTable(tableName);
      if (cols.msdp_fund_allocation_id) {
        await queryInterface.removeColumn(tableName, "msdp_fund_allocation_id");
      }
    }
  },
};

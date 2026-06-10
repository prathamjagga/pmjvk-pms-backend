"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projectFinancialDetails");
    if (tableInfo.total_uc_pending) {
      await queryInterface.changeColumn(
        "projectFinancialDetails",
        "total_uc_pending",
        {
          type: Sequelize.NUMERIC,
          allowNull: true,
        }
      );
    }
  },

  async down(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projectFinancialDetails");
    if (tableInfo.total_uc_pending) {
      await queryInterface.changeColumn(
        "projectFinancialDetails",
        "total_uc_pending",
        {
          type: Sequelize.SMALLINT,
          allowNull: true,
        }
      );
    }
  },
};

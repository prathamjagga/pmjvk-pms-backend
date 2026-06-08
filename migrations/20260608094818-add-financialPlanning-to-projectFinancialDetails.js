"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (!tableDefinition.financialPlanning) {
      await queryInterface.addColumn(
        "projectFinancialDetails",
        "financialPlanning",
        {
          type: Sequelize.JSON,
          allowNull: true,
        }
      );
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (tableDefinition.financialPlanning) {
      await queryInterface.removeColumn(
        "projectFinancialDetails",
        "financialPlanning"
      );
    }
  },
};

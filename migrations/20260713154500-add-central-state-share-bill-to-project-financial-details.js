"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projectFinancialDetails");

    if (!tableDefinition.central_share_bill) {
      await queryInterface.addColumn("projectFinancialDetails", "central_share_bill", {
        type: Sequelize.NUMERIC,
        allowNull: true,
      });
    }

    if (!tableDefinition.state_share_bill) {
      await queryInterface.addColumn("projectFinancialDetails", "state_share_bill", {
        type: Sequelize.NUMERIC,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projectFinancialDetails");

    if (tableDefinition.state_share_bill) {
      await queryInterface.removeColumn("projectFinancialDetails", "state_share_bill");
    }

    if (tableDefinition.central_share_bill) {
      await queryInterface.removeColumn("projectFinancialDetails", "central_share_bill");
    }
  },
};

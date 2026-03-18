"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // projectFinancialDetails
    await queryInterface.changeColumn("projectFinancialDetails", "centralSupport", {
      type: Sequelize.DOUBLE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "stateSupport", {
      type: Sequelize.DOUBLE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "totalProjectCost", {
      type: Sequelize.DOUBLE,
      allowNull: true,
    });

    // projects
    await queryInterface.changeColumn("projects", "unit_cost", {
      type: Sequelize.DOUBLE,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // projectFinancialDetails: reverting back to DECIMAL(20, 4)
    await queryInterface.changeColumn("projectFinancialDetails", "centralSupport", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "stateSupport", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
    await queryInterface.changeColumn("projectFinancialDetails", "totalProjectCost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // projects: reverting back to DECIMAL(20, 4)
    await queryInterface.changeColumn("projects", "unit_cost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Remove other cost fields from projects
    const projectsTableInfo = await queryInterface.describeTable('projects');
    if (projectsTableInfo['otherCostDescription']) {
      await queryInterface.removeColumn("projects", "otherCostDescription");
    }
    if (projectsTableInfo['otherCostTargetValue']) {
      await queryInterface.removeColumn("projects", "otherCostTargetValue");
    }
    if (projectsTableInfo['otherCostActualExpenditure']) {
      await queryInterface.removeColumn("projects", "otherCostActualExpenditure");
    }

    // Add other cost fields to projectFinancialDetails
    const financialDetailsTableInfo = await queryInterface.describeTable('projectFinancialDetails');
    if (!financialDetailsTableInfo['otherCostDescription']) {
      await queryInterface.addColumn("projectFinancialDetails", "otherCostDescription", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
    if (!financialDetailsTableInfo['otherCostTargetValue']) {
      await queryInterface.addColumn("projectFinancialDetails", "otherCostTargetValue", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
    }
    if (!financialDetailsTableInfo['otherCostActualExpenditure']) {
      await queryInterface.addColumn("projectFinancialDetails", "otherCostActualExpenditure", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    // Remove from projectFinancialDetails
    await queryInterface.removeColumn("projectFinancialDetails", "otherCostActualExpenditure");
    await queryInterface.removeColumn("projectFinancialDetails", "otherCostTargetValue");
    await queryInterface.removeColumn("projectFinancialDetails", "otherCostDescription");

    // Add back to projects
    await queryInterface.addColumn("projects", "otherCostDescription", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "otherCostTargetValue", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "otherCostActualExpenditure", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
  },
};


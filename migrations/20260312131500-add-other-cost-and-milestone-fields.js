"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Projects: add other cost fields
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

    // ProjectMilestones: add start/target dates and remove milestoneDate
    await queryInterface.addColumn("projectMilestones", "milestoneStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn("projectMilestones", "milestoneTargetDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.removeColumn("projectMilestones", "milestoneDate");
  },

  async down(queryInterface, Sequelize) {
    // Revert ProjectMilestones first
    await queryInterface.addColumn("projectMilestones", "milestoneDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.removeColumn("projectMilestones", "milestoneTargetDate");
    await queryInterface.removeColumn("projectMilestones", "milestoneStartDate");

    // Remove projects other cost fields
    await queryInterface.removeColumn("projects", "otherCostActualExpenditure");
    await queryInterface.removeColumn("projects", "otherCostTargetValue");
    await queryInterface.removeColumn("projects", "otherCostDescription");
  },
};


"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const projectsTableInfo = await queryInterface.describeTable('projects');
    const checkAndAddColumn = async (tableName, columnName, columnDefinition, tableInfo) => {
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    // Projects: add other cost fields
    await checkAndAddColumn("projects", "otherCostDescription", {
      type: Sequelize.TEXT,
      allowNull: true,
    }, projectsTableInfo);

    await checkAndAddColumn("projects", "otherCostTargetValue", {
      type: Sequelize.FLOAT,
      allowNull: true,
    }, projectsTableInfo);

    await checkAndAddColumn("projects", "otherCostActualExpenditure", {
      type: Sequelize.FLOAT,
      allowNull: true,
    }, projectsTableInfo);

    // ProjectMilestones: add start/target dates and remove milestoneDate
    const milestonesTableInfo = await queryInterface.describeTable('projectMilestones');
    await checkAndAddColumn("projectMilestones", "milestoneStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    }, milestonesTableInfo);

    await checkAndAddColumn("projectMilestones", "milestoneTargetDate", {
      type: Sequelize.DATE,
      allowNull: true,
    }, milestonesTableInfo);

    if (milestonesTableInfo["milestoneDate"]) {
      await queryInterface.removeColumn("projectMilestones", "milestoneDate");
    }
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


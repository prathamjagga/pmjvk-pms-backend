"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.approvalPipeline) {
      await queryInterface.addColumn("projects", "approvalPipeline", {
        type: Sequelize.JSON,
        allowNull: true,
      });
    }

    if (!tableDefinition.currentLevelIndex) {
      await queryInterface.addColumn("projects", "currentLevelIndex", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!tableDefinition.currentLevelStatus) {
      await queryInterface.addColumn("projects", "currentLevelStatus", {
        type: Sequelize.STRING(50),
        allowNull: true,
        defaultValue: "DRAFT",
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.currentLevelStatus) {
      await queryInterface.removeColumn("projects", "currentLevelStatus");
    }
    if (tableDefinition.currentLevelIndex) {
      await queryInterface.removeColumn("projects", "currentLevelIndex");
    }
    if (tableDefinition.approvalPipeline) {
      await queryInterface.removeColumn("projects", "approvalPipeline");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "geotaggingEligibilityAssignmentLogs"
    );

    if (!tableDefinition.reason) {
      await queryInterface.addColumn("geotaggingEligibilityAssignmentLogs", "reason", {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }

    if (!tableDefinition.notes) {
      await queryInterface.addColumn("geotaggingEligibilityAssignmentLogs", "notes", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "geotaggingEligibilityAssignmentLogs"
    );

    if (tableDefinition.notes) {
      await queryInterface.removeColumn("geotaggingEligibilityAssignmentLogs", "notes");
    }
    if (tableDefinition.reason) {
      await queryInterface.removeColumn("geotaggingEligibilityAssignmentLogs", "reason");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.hasActiveUcReconciliation) {
      await queryInterface.addColumn("projects", "hasActiveUcReconciliation", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!tableDefinition.hasActiveTenderReconciliation) {
      await queryInterface.addColumn(
        "projects",
        "hasActiveTenderReconciliation",
        {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: false,
        }
      );
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.hasActiveTenderReconciliation) {
      await queryInterface.removeColumn(
        "projects",
        "hasActiveTenderReconciliation"
      );
    }

    if (tableDefinition.hasActiveUcReconciliation) {
      await queryInterface.removeColumn(
        "projects",
        "hasActiveUcReconciliation"
      );
    }
  },
};

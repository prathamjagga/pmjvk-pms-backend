"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.hasActiveQprDrops) {
      await queryInterface.addColumn("projects", "hasActiveQprDrops", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!tableDefinition.hasActiveSparshBills) {
      await queryInterface.addColumn("projects", "hasActiveSparshBills", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.hasActiveSparshBills) {
      await queryInterface.removeColumn("projects", "hasActiveSparshBills");
    }

    if (tableDefinition.hasActiveQprDrops) {
      await queryInterface.removeColumn("projects", "hasActiveQprDrops");
    }
  },
};

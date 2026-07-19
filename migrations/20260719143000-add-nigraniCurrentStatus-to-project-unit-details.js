"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (!tableDefinition.nigraniCurrentStatus) {
      await queryInterface.addColumn("projectUnitDetails", "nigraniCurrentStatus", {
        type: Sequelize.STRING(32),
        allowNull: true,
        comment: "Legacy Nigrani Current Status: completed | wip | notStarted | new",
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (tableDefinition.nigraniCurrentStatus) {
      await queryInterface.removeColumn("projectUnitDetails", "nigraniCurrentStatus");
    }
  },
};

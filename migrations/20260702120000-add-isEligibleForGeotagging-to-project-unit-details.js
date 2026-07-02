"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (!tableDefinition.isEligibleForGeotagging) {
      await queryInterface.addColumn("projectUnitDetails", "isEligibleForGeotagging", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (tableDefinition.isEligibleForGeotagging) {
      await queryInterface.removeColumn("projectUnitDetails", "isEligibleForGeotagging");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (!tableDefinition.isNigrani) {
      await queryInterface.addColumn("projectUnitDetails", "isNigrani", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }

    if (!tableDefinition.isGeotagged) {
      await queryInterface.addColumn("projectUnitDetails", "isGeotagged", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projectUnitDetails");

    if (tableDefinition.isGeotagged) {
      await queryInterface.removeColumn("projectUnitDetails", "isGeotagged");
    }

    if (tableDefinition.isNigrani) {
      await queryInterface.removeColumn("projectUnitDetails", "isNigrani");
    }
  },
};

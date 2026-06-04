"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.createdByRole) {
      await queryInterface.addColumn("projects", "createdByRole", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }

    if (!tableDefinition.createdByDistrict) {
      await queryInterface.addColumn("projects", "createdByDistrict", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }

    if (!tableDefinition.createdByState) {
      await queryInterface.addColumn("projects", "createdByState", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.createdByState) {
      await queryInterface.removeColumn("projects", "createdByState");
    }
    if (tableDefinition.createdByDistrict) {
      await queryInterface.removeColumn("projects", "createdByDistrict");
    }
    if (tableDefinition.createdByRole) {
      await queryInterface.removeColumn("projects", "createdByRole");
    }
  },
};

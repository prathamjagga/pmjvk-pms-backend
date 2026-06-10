"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.batchId) {
      await queryInterface.addColumn("projects", "batchId", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.batchId) {
      await queryInterface.removeColumn("projects", "batchId");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("userProjects");

    if (!tableDefinition.remarks) {
      await queryInterface.addColumn("userProjects", "remarks", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("userProjects");

    if (tableDefinition.remarks) {
      await queryInterface.removeColumn("userProjects", "remarks");
    }
  },
};

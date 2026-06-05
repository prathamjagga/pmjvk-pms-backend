"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.priorityString) {
      await queryInterface.addColumn("projects", "priorityString", {
        type: Sequelize.STRING(30),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.priorityString) {
      await queryInterface.removeColumn("projects", "priorityString");
    }
  },
};

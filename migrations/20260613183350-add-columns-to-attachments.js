"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("attachments");

    if (!tableDefinition.isActive) {
      await queryInterface.addColumn("attachments", "status", {
        type: Sequelize.STRING(30),
      });
      await queryInterface.addColumn("attachments", "progress", {
        type: Sequelize.STRING(3),
      });
      await queryInterface.addColumn("attachments", "remarks", {
        type: Sequelize.TEXT,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("userProjects");

    if (tableDefinition.isActive) {
      await queryInterface.removeColumn("attachments", "status");
      await queryInterface.removeColumn("attachments", "progress");
      await queryInterface.removeColumn("attachments", "remarks");
    }
  },
};

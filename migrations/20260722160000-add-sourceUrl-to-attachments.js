"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("attachments");

    if (!tableDefinition.sourceUrl) {
      await queryInterface.addColumn("attachments", "sourceUrl", {
        type: Sequelize.TEXT,
        allowNull: true,
        comment: "Original external URL for attachments synced from Nigrani; null for mobile-app uploads",
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("attachments");

    if (tableDefinition.sourceUrl) {
      await queryInterface.removeColumn("attachments", "sourceUrl");
    }
  },
};

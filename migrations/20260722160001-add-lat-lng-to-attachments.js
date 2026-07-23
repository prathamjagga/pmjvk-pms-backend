"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("attachments");

    if (!tableDefinition.lat) {
      await queryInterface.addColumn("attachments", "lat", {
        type: Sequelize.DECIMAL(9, 6),
      allowNull: true,
      });
    }
    if (!tableDefinition.lng) {
      await queryInterface.addColumn("attachments", "lng", {
        type: Sequelize.DECIMAL(9, 6),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("attachments");

    if (tableDefinition.lat) {
      await queryInterface.removeColumn("attachments", "lat");
    }
    if (tableDefinition.lng) {
      await queryInterface.removeColumn("attachments", "lng");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("motherSanction");

    if (!tableDefinition.remarks) {
      await queryInterface.addColumn("motherSanction", "remarks", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("motherSanction");

    if (tableDefinition.remarks) {
      await queryInterface.removeColumn("motherSanction", "remarks");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("sectors");

    if (!tableDefinition.order) {
      await queryInterface.addColumn("sectors", "order", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("sectors");

    if (tableDefinition.order) {
      await queryInterface.removeColumn("sectors", "order");
    }
  },
};

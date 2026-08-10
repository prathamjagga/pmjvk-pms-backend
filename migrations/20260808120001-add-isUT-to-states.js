"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("states");

    if (!tableDefinition.isUT) {
      await queryInterface.addColumn("states", "isUT", {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("states");

    if (tableDefinition.isUT) {
      await queryInterface.removeColumn("states", "isUT");
    }
  },
};

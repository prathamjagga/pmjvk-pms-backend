"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("interestRemit");

    if (!tableDefinition.legacyId) {
      await queryInterface.addColumn("interestRemit", "legacyId", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("interestRemit");

    if (tableDefinition.legacyId) {
      await queryInterface.removeColumn("interestRemit", "legacyId");
    }
  },
};

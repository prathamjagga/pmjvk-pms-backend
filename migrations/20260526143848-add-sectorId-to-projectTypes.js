"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projectTypes");
    if (!tableInfo.sectorId) {
      await queryInterface.addColumn("projectTypes", "sectorId", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableInfo = await queryInterface.describeTable("projectTypes");
    if (tableInfo.sectorId) {
      await queryInterface.removeColumn("projectTypes", "sectorId");
    }
  },
};

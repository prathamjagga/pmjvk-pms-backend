"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("stateRelease");
    if (!table.releaseDate) {
      await queryInterface.addColumn("stateRelease", "releaseDate", {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable("stateRelease");
    if (table.releaseDate) {
      await queryInterface.removeColumn("stateRelease", "releaseDate");
    }
  },
};

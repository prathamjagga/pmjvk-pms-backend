"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projects");
    if (!tableInfo.stateId) return;

    await queryInterface.changeColumn("projects", "stateId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projects");
    if (!tableInfo.stateId) return;

    await queryInterface.changeColumn("projects", "stateId", {
      type: Sequelize.STRING(15),
      allowNull: false,
    });
  },
};

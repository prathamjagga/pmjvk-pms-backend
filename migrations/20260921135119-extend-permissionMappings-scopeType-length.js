"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn("permissionMappings", "scopeType", {
      type: Sequelize.STRING(40),
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn("permissionMappings", "scopeType", {
      type: Sequelize.STRING(20),
      allowNull: false,
    });
  },
};

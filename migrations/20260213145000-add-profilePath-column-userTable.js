'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('users');
    if (!tableInfo.profilePath) {
      await queryInterface.addColumn("users", "profilePath", {
          type: Sequelize.TEXT,
      });
    }
  },

  async down (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('users');
    if (tableInfo.profilePath) {
      await queryInterface.removeColumn("users", "profilePath");
    }
  }
};

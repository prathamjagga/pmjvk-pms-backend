'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projects');
    if (!tableInfo.year) {
      await queryInterface.addColumn("projects", "year", {
          type: Sequelize.STRING(4),
      });
    }
    if (!tableInfo.visitCount) {
      await queryInterface.addColumn("projects", "visitCount", {
          type: Sequelize.INTEGER,
          defaultValue:0
      });
    }
  },

  async down (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projects');
    if (tableInfo.year) {
      await queryInterface.removeColumn("projects", "year");
    }
    if (tableInfo.visitCount) {
      await queryInterface.removeColumn("projects", "visitCount");
    }
  }
};

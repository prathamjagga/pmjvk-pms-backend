'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projects');
    if (!tableInfo['infrastructureType']) {
      await queryInterface.addColumn('projects', 'infrastructureType', {
        type: Sequelize.STRING(25),
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projects');
    if (tableInfo['infrastructureType']) {
      await queryInterface.removeColumn('projects', 'infrastructureType');
    }
  }
};

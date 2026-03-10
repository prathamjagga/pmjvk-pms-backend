'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projectTypes');
    if (tableInfo['projectType']) {
      await queryInterface.removeColumn('projectTypes', 'projectType');
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn('projectTypes', 'projectType', {
      type: Sequelize.STRING,
      allowNull: true,
    });
  }
};

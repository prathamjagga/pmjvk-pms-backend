'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('pfmsData', 'projectId', {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: 'projects',
        key: 'Id'
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('pfmsData', 'projectId');
  }
};

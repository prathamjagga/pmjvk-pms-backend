'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.removeConstraint(
      'userProjects',
      'userProjects_projectId_fkey'
    );

    await queryInterface.addConstraint('userProjects', {
      fields: ['projectId'],
      type: 'foreign key',
      name: 'userProjects_projectId_fkey',
      references: {
        table: 'projectUnitDetails',
        field: 'Id'
      },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeConstraint(
      'userProjects',
      'userProjects_projectId_fkey'
    );

    await queryInterface.addConstraint('userProjects', {
      fields: ['projectId'],
      type: 'foreign key',
      name: 'userProjects_projectId_fkey',
      references: {
        table: 'projects',
        field: 'Id'
      },
      onUpdate: 'CASCADE',
      onDelete: 'CASCADE'
    });
  }
};
'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Remove the old foreign key constraint if it exists
    try {
        await queryInterface.removeConstraint('pfmsData', 'pfmsData_projectId_fkey');
    } catch (e) {
        console.log('Constraint pfmsData_projectId_fkey not found, skipping drop.');
    }

    // 2. CLEAR existing values as they are GUIDs and won't match projectUniqueId
    await queryInterface.sequelize.query('UPDATE "pfmsData" SET "projectId" = NULL');

    // 3. Change column type and size
    await queryInterface.changeColumn('pfmsData', 'projectId', {
      type: Sequelize.STRING(30),
      allowNull: true
    });

    // 3. Add new foreign key constraint to projects.projectUniqueId
    // Note: projectUniqueId must be unique in projects table (which it is)
    await queryInterface.addConstraint('pfmsData', {
      fields: ['projectId'],
      type: 'foreign key',
      name: 'pfmsData_projectId_projectUniqueId_fkey',
      references: {
        table: 'projects',
        field: 'projectUniqueId'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeConstraint('pfmsData', 'pfmsData_projectId_projectUniqueId_fkey');
    
    await queryInterface.changeColumn('pfmsData', 'projectId', {
      type: Sequelize.STRING(15),
      allowNull: true
    });

    await queryInterface.addConstraint('pfmsData', {
      fields: ['projectId'],
      type: 'foreign key',
      name: 'pfmsData_projectId_fkey',
      references: {
        table: 'projects',
        field: 'Id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  }
};

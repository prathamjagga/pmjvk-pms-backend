'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const checkAndAddColumn = async (tableName, columnName, columnDefinition) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    // 1. Add new project type columns to projectTypes table
    await checkAndAddColumn('projectTypes', 'project_type', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await checkAndAddColumn('projectTypes', 'pq_project_type', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await checkAndAddColumn('projectTypes', 'project_sub_type', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    // 2. Create sharingRatios table
    const sharingRatiosTableExists = await queryInterface.tableExists('sharingRatios');
    if (!sharingRatiosTableExists) {
      await queryInterface.createTable('sharingRatios', {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        state_share: {
          type: Sequelize.FLOAT,
          allowNull: true,
        },
        central_share: {
          type: Sequelize.FLOAT,
          allowNull: true,
        },
        createdBy: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        updatedBy: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
        }
      });
    }

    // 3. Add sharingRatioId to projects table
    await checkAndAddColumn('projects', 'sharingRatioId', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // 1. Remove sharingRatioId from projects table
    await queryInterface.removeColumn('projects', 'sharingRatioId');

    // 2. Drop sharingRatios table
    await queryInterface.dropTable('sharingRatios');

    // 3. Remove new project type columns from projectTypes table
    await queryInterface.removeColumn('projectTypes', 'project_sub_type');
    await queryInterface.removeColumn('projectTypes', 'pq_project_type');
    await queryInterface.removeColumn('projectTypes', 'project_type');
  }
};

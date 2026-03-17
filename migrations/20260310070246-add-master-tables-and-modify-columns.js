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

    // 1. Remove columns from projectTypes and rename
    const projectTypesTableInfo = await queryInterface.describeTable('projectTypes');
    if (projectTypesTableInfo['pq_project_type']) {
      await queryInterface.removeColumn('projectTypes', 'pq_project_type');
    }
    if (projectTypesTableInfo['project_sub_type']) {
      await queryInterface.removeColumn('projectTypes', 'project_sub_type');
    }
    if (projectTypesTableInfo['project_type'] && !projectTypesTableInfo['projectType']) {
      await queryInterface.renameColumn('projectTypes', 'project_type', 'projectType');
    }

    // 2. Create pqProjectTypes
    const pqProjectTypesTableExists = await queryInterface.tableExists('pqProjectTypes');
    if (!pqProjectTypesTableExists) {
      await queryInterface.createTable('pqProjectTypes', {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        name: {
          type: Sequelize.STRING(50),
          allowNull: false,
          unique: true
        },
        label: {
          type: Sequelize.STRING(50),
          allowNull: false,
          unique: true,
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

    // 3. Create projectSubTypes
    const projectSubTypesTableExists = await queryInterface.tableExists('projectSubTypes');
    if (!projectSubTypesTableExists) {
      await queryInterface.createTable('projectSubTypes', {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        name: {
          type: Sequelize.STRING(50),
          allowNull: false,
          unique: true
        },
        label: {
          type: Sequelize.STRING(50),
          allowNull: false,
          unique: true,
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

    // 4. Add state_id to sharingRatios
    await checkAndAddColumn('sharingRatios', 'state_id', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });

    // 5. Add columns to projects table
    await checkAndAddColumn('projects', 'unit_cost', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await checkAndAddColumn('projects', 'yearApproval', {
      type: Sequelize.STRING(4),
      allowNull: true,
    });
    await checkAndAddColumn('projects', 'pqProjectTypeId', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn('projects', 'projectSubTypeId', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // 1. Remove columns from projects
    await queryInterface.removeColumn('projects', 'projectSubTypeId');
    await queryInterface.removeColumn('projects', 'pqProjectTypeId');
    await queryInterface.removeColumn('projects', 'yearApproval');
    await queryInterface.removeColumn('projects', 'unit_cost');

    // 2. Remove state_id from sharingRatios
    await queryInterface.removeColumn('sharingRatios', 'state_id');

    // 3. Drop projectSubTypes
    await queryInterface.dropTable('projectSubTypes');

    // 4. Drop pqProjectTypes
    await queryInterface.dropTable('pqProjectTypes');

    // 5. Restore projectTypes columns
    await queryInterface.renameColumn('projectTypes', 'projectType', 'project_type');
    await queryInterface.addColumn('projectTypes', 'pq_project_type', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn('projectTypes', 'project_sub_type', {
      type: Sequelize.STRING,
      allowNull: true,
    });
  }
};

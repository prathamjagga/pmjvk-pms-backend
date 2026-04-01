'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('rolePermissions', {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false
      },
      roleId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: 'roles',
          key: 'Id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      moduleId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: 'appModules',
          key: 'Id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      permissionId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: 'appPermissions',
          key: 'Id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('rolePermissions');
  }
};

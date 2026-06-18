'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('permissionMappings', {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false
      },
      permissionId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: 'appPermissions',
          key: 'Id'
        }
      },
      actorRoleId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: 'roles',
          key: 'Id'
        }
      },
      targetRoleId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: 'roles',
          key: 'Id'
        }
      },
      scopeType: {
        type: Sequelize.STRING(20),
        allowNull: false,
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

  down: async (queryInterface) => {
    await queryInterface.dropTable('permissionMappings');
  }
};

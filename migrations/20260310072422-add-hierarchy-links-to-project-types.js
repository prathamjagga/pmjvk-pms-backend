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

    // 1. Add projectTypeId to pqProjectTypes
    await checkAndAddColumn('pqProjectTypes', 'projectTypeId', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });

    // 2. Add pqProjectTypeId to projectSubTypes
    await checkAndAddColumn('projectSubTypes', 'pqProjectTypeId', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('projectSubTypes', 'pqProjectTypeId');
    await queryInterface.removeColumn('pqProjectTypes', 'projectTypeId');
  }
};

'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const statesInfo = await queryInterface.describeTable('states');
    if (!statesInfo.stateCode) {
      await queryInterface.addColumn('states', 'stateCode', {
        type: Sequelize.CHAR(2),
        allowNull: true,
      });
    }
    
    const districtsInfo = await queryInterface.describeTable('districts');
    if (!districtsInfo.districtCode) {
      await queryInterface.addColumn('districts', 'districtCode', {
        type: Sequelize.CHAR(3),
        allowNull: true,
      });
    }

    const tableInfo = await queryInterface.describeTable('blocks');
    if (tableInfo.blockCode) {
      await queryInterface.changeColumn('blocks', 'blockCode', {
        type: Sequelize.CHAR(4),
        allowNull: true,
      });
    } else {
      await queryInterface.addColumn('blocks', 'blockCode', {
        type: Sequelize.CHAR(4),
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const statesInfo = await queryInterface.describeTable('states');
    if (statesInfo.stateCode) {
      await queryInterface.removeColumn('states', 'stateCode');
    }

    const districtsInfo = await queryInterface.describeTable('districts');
    if (districtsInfo.districtCode) {
      await queryInterface.removeColumn('districts', 'districtCode');
    }
    
    const tableInfo = await queryInterface.describeTable('blocks');
    if (tableInfo.blockCode) {
      // Revert blockCode back to INTEGER assuming it was previously INTEGER
      await queryInterface.changeColumn('blocks', 'blockCode', {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  }
};

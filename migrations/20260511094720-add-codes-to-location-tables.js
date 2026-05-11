'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('states', 'stateCode', {
      type: Sequelize.CHAR(2),
      allowNull: true,
    });
    
    await queryInterface.addColumn('districts', 'districtCode', {
      type: Sequelize.CHAR(3),
      allowNull: true,
    });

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
    await queryInterface.removeColumn('states', 'stateCode');
    await queryInterface.removeColumn('districts', 'districtCode');
    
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

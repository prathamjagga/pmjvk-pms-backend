'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('pfmsData');
    if (!tableInfo.stateId) {
      await queryInterface.addColumn('pfmsData', 'stateId', {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: 'states',
          key: 'Id'
        },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('pfmsData', 'stateId');
  }
};

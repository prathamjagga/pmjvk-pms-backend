'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('pfmsData', 'stateId', {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        table: 'states',
        field: 'Id'
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('pfmsData', 'stateId');
  }
};

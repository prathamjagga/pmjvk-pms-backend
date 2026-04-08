'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('pfmsData', 'billStatus', {
      type: Sequelize.STRING(50),
      allowNull: true,
    });

    await queryInterface.addColumn('pfmsData', 'remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('pfmsData', 'remarks');
    await queryInterface.removeColumn('pfmsData', 'billStatus');
  },
};


'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('projectFinancialDetails', 'maxEligibleAmt', {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('projectFinancialDetails', 'maxEligibleAmt');
  },
};


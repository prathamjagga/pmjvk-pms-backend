'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('projectFinancialDetails', 'centralShareApproved', {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    await queryInterface.addColumn('projectFinancialDetails', 'totalCostApproved', {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn('projectFinancialDetails', 'totalCostApproved');
    await queryInterface.removeColumn('projectFinancialDetails', 'centralShareApproved');
  },
};


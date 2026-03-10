'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // projects table
    await queryInterface.addColumn('projects', 'ec_number', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn('projects', 'ec_meeting_date', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    // projectFinancialDetails table
    await queryInterface.addColumn('projectFinancialDetails', 'total_central_release', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.addColumn('projectFinancialDetails', 'total_state_release', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.addColumn('projectFinancialDetails', 'total_uc_received', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.addColumn('projectFinancialDetails', 'total_central_expenditure', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.addColumn('projectFinancialDetails', 'total_billed_amount_rupees', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });
    await queryInterface.addColumn('projectFinancialDetails', 'total_billed_amount', {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    // projectUnitDetails table
    await queryInterface.addColumn('projectUnitDetails', 'number_of_units', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('projectUnitDetails', 'completed_not_functional_units', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('projectUnitDetails', 'completed_functional_units', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('projectUnitDetails', 'unit_dropped', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // projects table
    await queryInterface.removeColumn('projects', 'ec_number');
    await queryInterface.removeColumn('projects', 'ec_meeting_date');

    // projectFinancialDetails table
    await queryInterface.removeColumn('projectFinancialDetails', 'total_central_release');
    await queryInterface.removeColumn('projectFinancialDetails', 'total_state_release');
    await queryInterface.removeColumn('projectFinancialDetails', 'total_uc_received');
    await queryInterface.removeColumn('projectFinancialDetails', 'total_central_expenditure');
    await queryInterface.removeColumn('projectFinancialDetails', 'total_billed_amount_rupees');
    await queryInterface.removeColumn('projectFinancialDetails', 'total_billed_amount');

    // projectUnitDetails table
    await queryInterface.removeColumn('projectUnitDetails', 'number_of_units');
    await queryInterface.removeColumn('projectUnitDetails', 'completed_not_functional_units');
    await queryInterface.removeColumn('projectUnitDetails', 'completed_functional_units');
    await queryInterface.removeColumn('projectUnitDetails', 'unit_dropped');
  }
};

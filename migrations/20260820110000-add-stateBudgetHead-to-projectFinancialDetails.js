'use strict';

const TABLE = 'projectFinancialDetails';

/** Adds stateBudgetHead (PFMS budget allocation head code, e.g. 4225041022719530531VN)
 *  to projectFinancialDetails. Used when generating PFMS payment files from voucher batches. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable(TABLE);
    if (!tableDesc.stateBudgetHead) {
      await queryInterface.addColumn(TABLE, 'stateBudgetHead', {
        type: Sequelize.STRING(100),
        allowNull: true,
        comment: 'PFMS budget allocation head code for payment file generation (e.g. 4225041022719530531VN)',
      });
      console.log('Added column: stateBudgetHead to projectFinancialDetails');
    } else {
      console.log('Column stateBudgetHead already exists');
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable(TABLE);
    if (tableDesc.stateBudgetHead) {
      await queryInterface.removeColumn(TABLE, 'stateBudgetHead');
    }
  },
};

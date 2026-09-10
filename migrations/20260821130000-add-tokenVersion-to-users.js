'use strict';

/** Case II: Improper Session Termination fix.
 *  tokenVersion is embedded in every JWT at issue time.
 *  Logout increments it, invalidating all previously issued tokens for that user
 *  — even tokens captured and replayed by an attacker via Burp Suite.
 *  This provides server-side session destruction that works without Redis. */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable('users');
    if (!tableDesc.tokenVersion) {
      await queryInterface.addColumn('users', 'tokenVersion', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      });
      console.log('Added column: tokenVersion to users');
    } else {
      console.log('Column tokenVersion already exists');
    }
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable('users');
    if (tableDesc.tokenVersion) {
      await queryInterface.removeColumn('users', 'tokenVersion');
    }
  },
};

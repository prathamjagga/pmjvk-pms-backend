"use strict";

// Reverts 20261113120000-create-data-change-logs: DB change history is no longer stored in a
// table — before/after values now go to the daily log file (logs/DD-MM-YYYY-logs.txt), which
// is uploaded to the file server every night. The create migration is kept because it may
// already have run in some environments.

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS "dataChangeLogs"');
  },

  async down() {
    // Nothing to restore: re-running 20261113120000-create-data-change-logs recreates the table.
  },
};

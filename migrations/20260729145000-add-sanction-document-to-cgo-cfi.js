"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    for (const tableName of ["cgoCentralRelease", "cfiReturns"]) {
      const cols = await queryInterface.describeTable(tableName);
      if (!cols.sanction_document) {
        await queryInterface.addColumn(tableName, "sanction_document", {
          type: Sequelize.TEXT,
          allowNull: true,
        });
      }
    }
  },

  async down(queryInterface) {
    for (const tableName of ["cgoCentralRelease", "cfiReturns"]) {
      const cols = await queryInterface.describeTable(tableName);
      if (cols.sanction_document) {
        await queryInterface.removeColumn(tableName, "sanction_document");
      }
    }
  },
};

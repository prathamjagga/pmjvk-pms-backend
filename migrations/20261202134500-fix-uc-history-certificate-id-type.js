"use strict";

const TABLE_NAME = "project_uc_reconciliation_history";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable(TABLE_NAME);
    if (!tableInfo.certificate_id) {
      throw new Error(`${TABLE_NAME}.certificate_id column does not exist`);
    }

    const columnType = tableInfo.certificate_id.type.toLowerCase();
    if (columnType.includes("character varying") || columnType.includes("varchar")) {
      return;
    }

    await queryInterface.changeColumn(TABLE_NAME, "certificate_id", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
  },

  async down() {
    throw new Error(
      "Cannot safely revert certificate_id to INTEGER because UC certificate IDs are string identifiers."
    );
  },
};

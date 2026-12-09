"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (!tableDefinition.topupBill) {
      await queryInterface.addColumn("projectFinancialDetails", "topupBill", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "topupBill" = 0 WHERE "topupBill" IS NULL`
    );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (tableDefinition.topupBill) {
      await queryInterface.removeColumn(
        "projectFinancialDetails",
        "topupBill"
      );
    }
  },
};

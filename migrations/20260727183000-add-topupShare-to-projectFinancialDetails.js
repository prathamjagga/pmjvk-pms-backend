"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (!tableDefinition.topupShare) {
      await queryInterface.addColumn("projectFinancialDetails", "topupShare", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    } else {
      await queryInterface.changeColumn(
        "projectFinancialDetails",
        "topupShare",
        {
          type: Sequelize.DOUBLE,
          allowNull: true,
          defaultValue: 0,
        }
      );
    }

    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "topupShare" = 0 WHERE "topupShare" IS NULL`
    );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (tableDefinition.topupShare) {
      await queryInterface.removeColumn(
        "projectFinancialDetails",
        "topupShare"
      );
    }
  },
};

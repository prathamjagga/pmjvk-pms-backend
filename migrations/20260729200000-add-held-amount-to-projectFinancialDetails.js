"use strict";

/**
 * Adds held_amount / held_amount_rupees to track the SPARSH bill amounts
 * currently "reserved" against a project — netAmount is held the moment a
 * bill is linked/allocated to a project, and released (unheld) either when
 * the bill is rejected (at any stage) or when it's finally approved by PAO
 * (at which point it converts into total_billed_amount instead).
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (!tableDefinition.held_amount) {
      await queryInterface.addColumn("projectFinancialDetails", "held_amount", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    if (!tableDefinition.held_amount_rupees) {
      await queryInterface.addColumn("projectFinancialDetails", "held_amount_rupees", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "held_amount" = 0 WHERE "held_amount" IS NULL`
    );
    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "held_amount_rupees" = 0 WHERE "held_amount_rupees" IS NULL`
    );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );
    if (tableDefinition.held_amount) {
      await queryInterface.removeColumn("projectFinancialDetails", "held_amount");
    }
    if (tableDefinition.held_amount_rupees) {
      await queryInterface.removeColumn("projectFinancialDetails", "held_amount_rupees");
    }
  },
};

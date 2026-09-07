"use strict";

/**
 * Adds held_amount_central / held_amount_central_rupees — the CENTRAL-ONLY
 * portion of held_amount/held_amount_rupees.
 *
 * held_amount/held_amount_rupees track the SPARSH bill's full GROSS amount
 * (central + state share combined) reserved against a project the moment a
 * bill is linked/allocated. That's fine for a plain "money reserved" display,
 * but the eligibility check (onlyIncludeEligibleAmtProjects, the allocation
 * gate in fms-ms's updateProjectId) compares committed amounts against
 * centralSupport, which is CENTRAL-ONLY — using the gross held_amount there
 * counts the state's share against the central ceiling too, understating a
 * project's real remaining headroom by however much of its held bills is
 * state share (same class of bug total_billed_amount vs central_share_bill
 * was for the billed side). held_amount_central/held_amount_central_rupees
 * exist so eligibility math can use a genuinely central-only figure instead.
 *
 * New columns default to 0 and are NOT backfilled here — every project with
 * a nonzero held_amount right now has this same gross-vs-central bug baked
 * into its held_amount and needs a proper one-time recompute from live
 * fmsSparshBill rows (a data-fix reviewed against the audit query, not a
 * blind migration-time UPDATE).
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );

    if (!tableDefinition.held_amount_central) {
      await queryInterface.addColumn("projectFinancialDetails", "held_amount_central", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    if (!tableDefinition.held_amount_central_rupees) {
      await queryInterface.addColumn("projectFinancialDetails", "held_amount_central_rupees", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "held_amount_central" = 0 WHERE "held_amount_central" IS NULL`
    );
    await queryInterface.sequelize.query(
      `UPDATE "projectFinancialDetails" SET "held_amount_central_rupees" = 0 WHERE "held_amount_central_rupees" IS NULL`
    );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectFinancialDetails"
    );
    if (tableDefinition.held_amount_central) {
      await queryInterface.removeColumn("projectFinancialDetails", "held_amount_central");
    }
    if (tableDefinition.held_amount_central_rupees) {
      await queryInterface.removeColumn("projectFinancialDetails", "held_amount_central_rupees");
    }
  },
};

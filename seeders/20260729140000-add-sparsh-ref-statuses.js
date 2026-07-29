"use strict";

const { sequelize, refStatuses } = require("../models");

/**
 * Maps the SPARSH ministry-approval chain (State -> Ministry -> Section -> PAO)
 * onto the shared refStatuses vocabulary already used by projects.refStatusId.
 * "Approved" and "Rejected" are exact-wording matches with existing rows, reused
 * as-is; "Pending State/Ministry Approval", "Sent to Section", and "Pending PAO
 * Approval" have no prior equivalent, so they're added as new rows with fresh
 * legacyId values (22-25) that don't collide with the legacy ref_status range (1-21).
 */
const NEW_ROWS = [
  { Id: "nsdwv3d6k6aml72", name: "Pending State Approval", label: "Pending State Approval", legacyId: 22 },
  { Id: "o99r87v6ia8d0oq", name: "Pending Ministry Approval", label: "Pending Ministry Approval", legacyId: 23 },
  { Id: "1kidfql1z5k7wwl", name: "Sent to Section", label: "Sent to Section", legacyId: 24 },
  { Id: "6dhfu2ltu0o0bkj", name: "Pending PAO Approval", label: "Pending PAO Approval", legacyId: 25 },
];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      for (const row of NEW_ROWS) {
        const existing = await refStatuses.findByPk(row.Id, { transaction });
        if (!existing) {
          await refStatuses.create(row, { transaction });
          console.log(`refStatuses row created: ${row.name} (legacyId=${row.legacyId})`);
        }
      }
    });
  },

  async down() {
    await refStatuses.destroy({ where: { Id: NEW_ROWS.map((r) => r.Id) } });
  },
};

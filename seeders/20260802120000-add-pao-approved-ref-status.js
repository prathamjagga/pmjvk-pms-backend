"use strict";

const { sequelize, refStatuses } = require("../models");

/**
 * PAO's approve click no longer closes a SPARSH bill outright — it books the
 * money (held -> billed) and marks a new intermediate "PAO Approved" state.
 * The bill only becomes truly terminal "Closed" when the Summary Section
 * file is re-uploaded and PFMS's own SanctionStatus for that payment file
 * reads "Closed" (see sparshService._autoResolvePaoFromSanctionStatus).
 * legacyId=26 continues the SPARSH-specific range added alongside 22-25.
 */
const NEW_ROWS = [
  { Id: "sdh9wujmqr5r7r0", name: "PAO Approved", label: "PAO Approved", legacyId: 26 },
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

"use strict";

const { sequelize, refStatuses } = require("../models");
const {
  STATUS,
  STATUS_LABELS,
  normalizeStatusName,
} = require("../utils/proposalStatus");

/**
 * Seeds the proposal workflow vocabulary onto the shared refStatuses master
 * (projects.refStatusId). Most rows already exist from the legacy PMJVK
 * vocabulary — they are matched by normalized name and left untouched, so only
 * genuinely new rows ("Sent to Line Ministry", "Administrative Sanction
 * Generated") get inserted. legacyId 40+ stays clear of the legacy range (1-21)
 * and the SPARSH range (22-26).
 */
const ROWS = [
  { Id: "prpsts_draft", name: STATUS.DRAFT, legacyId: 40 },
  { Id: "prpsts_submit", name: STATUS.SUBMITTED, legacyId: 41 },
  { Id: "prpsts_retstate", name: STATUS.PENDING_RETURNED_BY_STATE, legacyId: 42 },
  { Id: "prpsts_recslc", name: STATUS.RECOMMENDED_FOR_SLC, legacyId: 43 },
  { Id: "prpsts_appslc", name: STATUS.APPROVED_BY_SLC, legacyId: 44 },
  { Id: "prpsts_notslc", name: STATUS.NOT_APPROVED_BY_SLC, legacyId: 45 },
  { Id: "prpsts_recforsc", name: STATUS.RECOMMENDED_FOR_SC, legacyId: 46 },
  { Id: "prpsts_sentlm", name: STATUS.SENT_TO_LINE_MINISTRY, legacyId: 47 },
  { Id: "prpsts_retsc", name: STATUS.PENDING_RETURNED_BY_SC, legacyId: 48 },
  { Id: "prpsts_recbysc", name: STATUS.RECOMMENDED_BY_SC, legacyId: 49 },
  { Id: "prpsts_notsc", name: STATUS.NOT_RECOMMENDED_FOR_SC, legacyId: 50 },
  {
    Id: "prpsts_asgen",
    name: STATUS.ADMINISTRATIVE_SANCTION_GENERATED,
    legacyId: 51,
  },
];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const existing = await refStatuses.findAll({
        attributes: ["Id", "name"],
        transaction,
      });
      const existingByName = new Set(
        existing.map((row) => normalizeStatusName(row.name))
      );
      const existingIds = new Set(existing.map((row) => row.Id));

      for (const row of ROWS) {
        if (existingByName.has(normalizeStatusName(row.name))) continue;
        if (existingIds.has(row.Id)) continue;

        await refStatuses.create(
          {
            Id: row.Id,
            name: row.name,
            label: STATUS_LABELS[row.name] || row.name,
            legacyId: row.legacyId,
          },
          { transaction }
        );
        console.log(`refStatuses row created: ${row.name} (legacyId=${row.legacyId})`);
      }
    });
  },

  async down() {
    await refStatuses.destroy({ where: { Id: ROWS.map((row) => row.Id) } });
  },
};

"use strict";

/**
 * AI photo validation columns on attachments.
 * Filled by PMS from POST /v1/photos/validate (sync) and GET /v1/history/{id} (async).
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable("attachments");

    const addIfMissing = async (col, def) => {
      if (!tableDesc[col]) {
        await queryInterface.addColumn("attachments", col, def);
        console.log(`Added column: ${col} to attachments`);
      } else {
        console.log(`Column ${col} already exists on attachments`);
      }
    };

    // Sync validate — POST /v1/photos/validate
    await addIfMissing("aiVerdict", {
      type: Sequelize.STRING(16),
      allowNull: true,
      comment: "OK | RETAKE",
    });
    await addIfMissing("aiReasons", {
      type: Sequelize.JSONB,
      allowNull: true,
      comment: 'Reason codes e.g. ["LOW_QUALITY","DUPLICATE_IMAGES"]',
    });
    await addIfMissing("aiReasonMessage", {
      type: Sequelize.TEXT,
      allowNull: true,
      comment: "Human-readable retake message for UI",
    });
    await addIfMissing("aiCheckedAt", {
      type: Sequelize.DATE,
      allowNull: true,
      comment: "When sync validate result was saved",
    });
    await addIfMissing("aiStatus", {
      type: Sequelize.STRING(16),
      allowNull: true,
      comment: "pending | done | error",
    });
    await addIfMissing("aiError", {
      type: Sequelize.TEXT,
      allowNull: true,
      comment: "Error text if AI validate call failed",
    });

    // History job — per-photo result after GET /v1/history/{job_id}
    await addIfMissing("aiHistoryFlags", {
      type: Sequelize.JSONB,
      allowNull: true,
      comment: 'e.g. ["REUSED_PRIOR_PHOTO"]',
    });
    await addIfMissing("aiHistoryDetail", {
      type: Sequelize.JSONB,
      allowNull: true,
      comment:
        "Per-photo history evidence (status, similarity, matched prior attachment ids when available)",
    });
    await addIfMissing("aiHistoryCheckedAt", {
      type: Sequelize.DATE,
      allowNull: true,
      comment: "When history result was applied to this row",
    });
  },

  async down(queryInterface) {
    const tableDesc = await queryInterface.describeTable("attachments");
    const cols = [
      "aiVerdict",
      "aiReasons",
      "aiReasonMessage",
      "aiCheckedAt",
      "aiStatus",
      "aiError",
      "aiHistoryFlags",
      "aiHistoryDetail",
      "aiHistoryCheckedAt",
    ];
    for (const col of cols) {
      if (tableDesc[col]) {
        await queryInterface.removeColumn("attachments", col);
      }
    }
  },
};

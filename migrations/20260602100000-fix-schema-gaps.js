"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qi = queryInterface;

    const tableExists = async (tableName) => {
      const tables = await qi.showAllTables();
      const normalized = tables.map((t) => {
        const name = typeof t === "string" ? t : t.tableName || t.name;
        return String(name).toLowerCase();
      });
      return normalized.includes(String(tableName).toLowerCase());
    };

    const describe = async (tableName) => {
      if (!(await tableExists(tableName))) return null;
      return qi.describeTable(tableName);
    };

    const addColumnIfMissing = async (tableName, columnName, definition) => {
      const info = await describe(tableName);
      if (!info || info[columnName]) return;
      await qi.addColumn(tableName, columnName, definition);
    };

    const changeColumnIfExists = async (tableName, columnName, definition) => {
      const info = await describe(tableName);
      if (!info || !info[columnName]) return;
      await qi.changeColumn(tableName, columnName, definition);
    };

    // ─── Fix 1: blocks.districtId → DROP NOT NULL ─────────────
    await changeColumnIfExists("blocks", "districtId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: { model: "districts", key: "Id" },
    });

    // ─── Fix 2: projectFinancialDetails.totalCost NUMERIC ──────
    await addColumnIfMissing("projectFinancialDetails", "totalCost", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
    });

    // ─── Fix 3 & 4: msdp_uc_certificate created_by/updated_by → TEXT ──
    await changeColumnIfExists("msdp_uc_certificate", "created_by", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await changeColumnIfExists("msdp_uc_certificate", "updated_by", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    // ─── Fix 5: msdp_submited_uc_certificate_post_sna created_by/updated_by → TEXT ──
    await changeColumnIfExists(
      "msdp_submited_uc_certificate_post_sna",
      "created_by",
      { type: Sequelize.TEXT, allowNull: false }
    );
    await changeColumnIfExists(
      "msdp_submited_uc_certificate_post_sna",
      "updated_by",
      { type: Sequelize.TEXT, allowNull: true }
    );

  },

  async down(queryInterface, Sequelize) {
    const qi = queryInterface;

    const removeColumnIfExists = async (tableName, columnName) => {
      try {
        const info = await qi.describeTable(tableName);
        if (info[columnName]) await qi.removeColumn(tableName, columnName);
      } catch {
        // table may not exist
      }
    };

    // Revert blocks.districtId back to NOT NULL
    await qi.changeColumn("blocks", "districtId", {
      type: Sequelize.STRING(15),
      allowNull: false,
      references: { model: "districts", key: "Id" },
    });

    await removeColumnIfExists("projectFinancialDetails", "totalCost");

    for (const col of [
      "bill_no",
      "state_code",
      "dist_code",
      "old_gross_amount",
      "center_share_bill",
      "state_share_bill",
      "is_mapped",
      "status",
      "old_approved_status",
      "remark",
      "created_by",
      "updated_by",
      "ministry_updated_by",
      "ministry_updated_at",
    ]) {
      await removeColumnIfExists("pfmsData", col);
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qi = queryInterface;
    const transaction = await qi.sequelize.transaction();

    const TABLES = [
      "states",
      "districts",
      "blocks",
      "sectors",
      "lineMinisteries",
      "projectSchemes",
      "pqProjectTypes",
      "projectFinancialDetails",
      "projectLandDetails",
      "motherSanction",
      "msdp_uc_certificate",
      "msdp_submited_uc_certificate",
      "msdp_submited_uc_certificate_post_sna",
      "cgoCentralRelease",
      "cfiReturns",
      "pfmsData",
      "fmsSparshData",
      "fmsUcReconciliation",
      "fmsUcReconciliationProjects",
    ];

    try {
      const tableExists = async (tableName) => {
        const tables = await qi.showAllTables({ transaction });
        const normalized = tables.map((t) => {
          const name = typeof t === "string" ? t : t.tableName || t.name;
          return String(name);
        });
        return (
          normalized.includes(tableName) ||
          normalized.map((n) => n.toLowerCase()).includes(tableName.toLowerCase())
        );
      };

      for (const tableName of TABLES) {
        if (!(await tableExists(tableName))) {
          console.log(`Skipping "${tableName}" — table does not exist.`);
          continue;
        }

        const info = await qi.describeTable(tableName, { transaction });
        if (info.legacyId) {
          console.log(`Skipping "${tableName}" — column "legacyId" already exists.`);
          continue;
        }

        console.log(`Adding column "legacyId" to "${tableName}"...`);
        await qi.addColumn(
          tableName,
          "legacyId",
          { type: Sequelize.INTEGER, allowNull: true },
          { transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const qi = queryInterface;
    const transaction = await qi.sequelize.transaction();

    // Do not drop legacyId from tables that already had it before this migration.
    const TABLES = [
      "states",
      "districts",
      "blocks",
      "sectors",
      "lineMinisteries",
      "projectSchemes",
      "pqProjectTypes",
      "projectFinancialDetails",
      "projectLandDetails",
      "motherSanction",
      "cgoCentralRelease",
      "cfiReturns",
      "pfmsData",
      "fmsSparshData",
      "fmsUcReconciliation",
      "fmsUcReconciliationProjects",
    ];

    try {
      const tableExists = async (tableName) => {
        const tables = await qi.showAllTables({ transaction });
        const normalized = tables.map((t) => {
          const name = typeof t === "string" ? t : t.tableName || t.name;
          return String(name);
        });
        return (
          normalized.includes(tableName) ||
          normalized.map((n) => n.toLowerCase()).includes(tableName.toLowerCase())
        );
      };

      for (const tableName of TABLES) {
        if (!(await tableExists(tableName))) continue;
        const info = await qi.describeTable(tableName, { transaction });
        if (!info.legacyId) continue;
        await qi.removeColumn(tableName, "legacyId", { transaction });
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};

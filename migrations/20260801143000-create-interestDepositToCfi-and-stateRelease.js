"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const normalized = tables.map((t) =>
      typeof t === "string" ? t : t.tableName || t.table_name || String(t)
    );

    const commonAudit = {
      createdBy: { type: Sequelize.STRING(15), allowNull: true },
      updatedBy: { type: Sequelize.STRING(15), allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false },
      updatedAt: { type: Sequelize.DATE, allowNull: false },
    };

    if (!normalized.includes("interestDepositToCfi")) {
      await queryInterface.createTable("interestDepositToCfi", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        amount: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        date: { type: Sequelize.DATEONLY, allowNull: true },
        financialYear: { type: Sequelize.STRING(15), allowNull: true },
        challanNo: { type: Sequelize.STRING(255), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        stateId: { type: Sequelize.STRING(15), allowNull: true },
        ...commonAudit,
      });
    }

    if (!normalized.includes("stateRelease")) {
      await queryInterface.createTable("stateRelease", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        financialYear: { type: Sequelize.STRING(15), allowNull: true },
        amount: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        releaseNo: { type: Sequelize.STRING(255), allowNull: true },
        sanctionNo: { type: Sequelize.STRING(25), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        stateId: { type: Sequelize.STRING(15), allowNull: true },
        ...commonAudit,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable("stateRelease").catch(() => {});
    await queryInterface.dropTable("interestDepositToCfi").catch(() => {});
  },
};

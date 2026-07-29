"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const motherCols = await queryInterface.describeTable("motherSanction");

    if (!motherCols.createdBy) {
      await queryInterface.addColumn("motherSanction", "createdBy", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }
    if (!motherCols.updatedBy) {
      await queryInterface.addColumn("motherSanction", "updatedBy", {
        type: Sequelize.STRING(15),
        allowNull: true,
      });
    }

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

    if (!normalized.includes("cfiReturns")) {
      await queryInterface.createTable("cfiReturns", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        amount: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        returnDate: { type: Sequelize.DATEONLY, allowNull: true },
        stateId: { type: Sequelize.STRING(15), allowNull: true },
        sanctionNo: { type: Sequelize.STRING(255), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        ...commonAudit,
      });
    }

    if (!normalized.includes("cgoCentralRelease")) {
      await queryInterface.createTable("cgoCentralRelease", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        amount: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        releaseDate: { type: Sequelize.DATEONLY, allowNull: true },
        stateId: { type: Sequelize.STRING(15), allowNull: true },
        cgoType: { type: Sequelize.STRING(500), allowNull: true },
        sanctionNo: { type: Sequelize.STRING(255), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        ...commonAudit,
      });
    }

    if (!normalized.includes("interestRemit")) {
      await queryInterface.createTable("interestRemit", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        amount: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        remittanceDate: { type: Sequelize.DATEONLY, allowNull: true },
        stateId: { type: Sequelize.STRING(15), allowNull: true },
        sanctionNo: { type: Sequelize.STRING(255), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        ...commonAudit,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable("interestRemit").catch(() => {});
    await queryInterface.dropTable("cgoCentralRelease").catch(() => {});
    await queryInterface.dropTable("cfiReturns").catch(() => {});

    const motherCols = await queryInterface.describeTable("motherSanction");
    if (motherCols.updatedBy) {
      await queryInterface.removeColumn("motherSanction", "updatedBy");
    }
    if (motherCols.createdBy) {
      await queryInterface.removeColumn("motherSanction", "createdBy");
    }
  },
};

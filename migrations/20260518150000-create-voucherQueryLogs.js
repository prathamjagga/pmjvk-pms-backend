"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Add queryUniqueId to voucherApprovals
    const tableInfo = await queryInterface.describeTable("voucherApprovals");
    if (!tableInfo.queryUniqueId) {
      await queryInterface.addColumn("voucherApprovals", "queryUniqueId", {
        type: Sequelize.STRING(50),
        allowNull: true,
      });
    }

    // 2. Create voucherQueryLogs table
    const tableExists = await queryInterface.tableExists("voucherQueryLogs");
    if (!tableExists) {
      await queryInterface.createTable("voucherQueryLogs", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        queryUniqueId: {
          type: Sequelize.STRING(50),
          allowNull: false,
          unique: true,
        },
        voucherId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "vouchers",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        level: {
          type: Sequelize.STRING(50),
          allowNull: false,
        },
        queriedBy: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: {
            model: "users",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        queryText: {
          type: Sequelize.TEXT,
          allowNull: false,
        },
        queryRaisedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        queryResponse: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        queryRespondedAt: {
          type: Sequelize.DATE,
          allowNull: true,
        },
        status: {
          type: Sequelize.STRING(25),
          allowNull: false,
          defaultValue: "Raised",
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("voucherQueryLogs");
    if (tableExists) {
      await queryInterface.dropTable("voucherQueryLogs");
    }

    const tableInfo = await queryInterface.describeTable("voucherApprovals");
    if (tableInfo.queryUniqueId) {
      await queryInterface.removeColumn("voucherApprovals", "queryUniqueId");
    }
  },
};

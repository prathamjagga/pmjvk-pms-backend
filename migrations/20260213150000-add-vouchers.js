"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Create Vouchers Table
    const vouchersTableExists = await queryInterface.tableExists("vouchers");
    if (!vouchersTableExists) {
      await queryInterface.createTable("vouchers", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
        voucherNumber: { type: Sequelize.STRING(50), allowNull: false, unique: true },
        projectId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "projects",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        expenseType: { type: Sequelize.STRING(100), allowNull: false },
        amount: { type: Sequelize.DECIMAL(15, 2), allowNull: false },
        status: { type: Sequelize.STRING(25), defaultValue: "Pending" },
        currentStage: { type: Sequelize.STRING(25), defaultValue: "L1" }, // L1, L2, L3, Completed
        description: { type: Sequelize.TEXT, allowNull: true },
        voucherDate: { type: Sequelize.DATEONLY, allowNull: true },
        attachmentUrl: { type: Sequelize.STRING, allowNull: true },
        createdBy: { type: Sequelize.STRING(15), allowNull: true },
        updatedBy: { type: Sequelize.STRING(15), allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      });
    }

    // 2. Create Voucher Approvals Table
    const voucherApprovalsTableExists = await queryInterface.tableExists("voucherApprovals");
    if (!voucherApprovalsTableExists) {
      await queryInterface.createTable("voucherApprovals", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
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
        level: { type: Sequelize.STRING(50), allowNull: false }, // e.g., "L1", "L2", "L3"
        status: { type: Sequelize.STRING(25), defaultValue: "Waiting" },
        approvedBy: { type: Sequelize.STRING(15), allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        actionDate: { type: Sequelize.DATE, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("voucherApprovals");
    await queryInterface.dropTable("vouchers");
  },
};

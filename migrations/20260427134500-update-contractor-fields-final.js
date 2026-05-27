"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const normalizedTables = tables.map((t) => {
      const name = typeof t === "string" ? t : t.tableName || t.name;
      return String(name).toLowerCase();
    });
    const hasVouchers = normalizedTables.includes("vouchers");

    // 1. Drop foreign keys referencing contractors
    await queryInterface.removeColumn("projects", "contractorId");
    if (hasVouchers) {
      await queryInterface.removeColumn("vouchers", "contractorId");
    }

    // 2. Drop the existing contractors table
    await queryInterface.dropTable("contractors");

    // 3. Create contractors table with the correct hierarchy (column order)
    await queryInterface.createTable("contractors", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      contractorName: {
        type: Sequelize.STRING(200),
        allowNull: false,
      },
      contractorType: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      contractorCategory: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      mobile: {
        type: Sequelize.STRING(20),
        allowNull: true,
      },
      email: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      address: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      panNumber: {
        type: Sequelize.STRING(10),
        allowNull: true,
      },
      gstNumber: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      tinNumber: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      accountNumber: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      accountHolderName: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      ifscCode: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      bankName: {
        type: Sequelize.STRING(200),
        allowNull: true,
      },
      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "Active",
      },
      createdBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      updatedBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      approvedBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      approvedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
    });

    // 4. Add back foreign keys to projects and vouchers
    await queryInterface.addColumn("projects", "contractorId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: { model: "contractors", key: "Id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    if (hasVouchers) {
      await queryInterface.addColumn("vouchers", "contractorId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "contractors", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }
  },

  down: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const normalizedTables = tables.map((t) => {
      const name = typeof t === "string" ? t : t.tableName || t.name;
      return String(name).toLowerCase();
    });
    const hasVouchers = normalizedTables.includes("vouchers");

    // Reverse the process
    await queryInterface.removeColumn("projects", "contractorId");
    if (hasVouchers) {
      await queryInterface.removeColumn("vouchers", "contractorId");
    }
    await queryInterface.dropTable("contractors");

    // Recreate original table
    await queryInterface.createTable("contractors", {
      Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
      name: { type: Sequelize.STRING(200), allowNull: false },
      accountNumber: { type: Sequelize.STRING(50), allowNull: false },
      ifscCode: { type: Sequelize.STRING(20), allowNull: false },
      bankName: { type: Sequelize.STRING(200), allowNull: true },
      panNumber: { type: Sequelize.STRING(10), allowNull: true },
      isActive: { type: Sequelize.BOOLEAN, defaultValue: true, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") },
    });

    // Add back foreign keys
    await queryInterface.addColumn("projects", "contractorId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: { model: "contractors", key: "Id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
    if (hasVouchers) {
      await queryInterface.addColumn("vouchers", "contractorId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "contractors", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }
  },
};

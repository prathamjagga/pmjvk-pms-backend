"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable("voucherDeductions", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      voucherId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "vouchers", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      headDeductionId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "headDeductions", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },
      deductionAmount: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: false,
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
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable("voucherDeductions");
  },
};

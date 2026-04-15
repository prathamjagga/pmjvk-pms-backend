"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn("vouchers", "billNumber", {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
    await queryInterface.addColumn("vouchers", "invoiceDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.addColumn("vouchers", "netPayment", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true,
      comment: "Gross amount minus total deductions",
    });
    await queryInterface.addColumn("vouchers", "contractorId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: { model: "contractors", key: "Id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn("vouchers", "billNumber");
    await queryInterface.removeColumn("vouchers", "invoiceDate");
    await queryInterface.removeColumn("vouchers", "netPayment");
    await queryInterface.removeColumn("vouchers", "contractorId");
  },
};

"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("voucherApprovals", "queryRaisedAt", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn("voucherApprovals", "queriedBy", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("voucherApprovals", "queryResponse", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("voucherApprovals", "queryRespondedAt", {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("voucherApprovals", "queryRaisedAt");
    await queryInterface.removeColumn("voucherApprovals", "queriedBy");
    await queryInterface.removeColumn("voucherApprovals", "queryResponse");
    await queryInterface.removeColumn("voucherApprovals", "queryRespondedAt");
  },
};

"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("voucherQueryMessages");
    if (!tableExists) {
      await queryInterface.createTable("voucherQueryMessages", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        queryUniqueId: {
          type: Sequelize.STRING(50),
          allowNull: false,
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
        senderId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "users",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },
        senderRole: {
          type: Sequelize.STRING(50),
          allowNull: false,
        },
        message: {
          type: Sequelize.TEXT,
          allowNull: false,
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
    const tableExists = await queryInterface.tableExists("voucherQueryMessages");
    if (tableExists) {
      await queryInterface.dropTable("voucherQueryMessages");
    }
  },
};

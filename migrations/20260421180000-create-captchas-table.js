"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("captchas").catch(() => null);
    if (!tableDescription) {
      await queryInterface.createTable("captchas", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        captchaText: {
          type: Sequelize.STRING(255),
          allowNull: false,
        },
        captchaExpiryTime: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        createdAt: {
          allowNull: false,
          type: Sequelize.DATE,
          defaultValue: Sequelize.fn("NOW"),
        },
        updatedAt: {
          allowNull: false,
          type: Sequelize.DATE,
          defaultValue: Sequelize.fn("NOW"),
        },
      });
    }
  },

  async down(queryInterface) {
    const tableDescription = await queryInterface.describeTable("captchas").catch(() => null);
    if (tableDescription) {
      await queryInterface.dropTable("captchas");
    }
  },
};

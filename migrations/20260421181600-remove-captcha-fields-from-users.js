"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const tableDescription = await queryInterface.describeTable("users");

    if (tableDescription.captchaExpiryTime) {
      await queryInterface.removeColumn("users", "captchaExpiryTime");
    }

    if (tableDescription.lastCaptchaText) {
      await queryInterface.removeColumn("users", "lastCaptchaText");
    }
  },

  async down(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    if (!tableDescription.lastCaptchaText) {
      await queryInterface.addColumn("users", "lastCaptchaText", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }

    if (!tableDescription.captchaExpiryTime) {
      await queryInterface.addColumn("users", "captchaExpiryTime", {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
  },
};

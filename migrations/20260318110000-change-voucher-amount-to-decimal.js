"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn("vouchers", "amount", {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: false,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn("vouchers", "amount", {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: false,
    });
  },
};

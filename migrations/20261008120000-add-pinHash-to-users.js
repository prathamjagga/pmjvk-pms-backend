"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");
    if (!tableDescription.pinHash) {
      await queryInterface.addColumn("users", "pinHash", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDescription = await queryInterface.describeTable("users");
    if (tableDescription.pinHash) {
      await queryInterface.removeColumn("users", "pinHash");
    }
  },
};

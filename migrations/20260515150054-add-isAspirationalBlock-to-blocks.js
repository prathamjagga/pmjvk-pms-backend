"use strict";
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("blocks");
    if (!tableInfo.isAspirationalBlock) {
      await queryInterface.addColumn("blocks", "isAspirationalBlock", {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
        allowNull: false,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("blocks", "isAspirationalBlock");
  },
};

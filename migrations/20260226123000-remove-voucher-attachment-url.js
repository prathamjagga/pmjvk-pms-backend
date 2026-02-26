"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("vouchers");
    if (tableExists) {
      const tableDefinition = await queryInterface.describeTable("vouchers");
      if (tableDefinition.attachmentUrl) {
        await queryInterface.removeColumn("vouchers", "attachmentUrl");
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("vouchers");
    if (tableExists) {
      const tableDefinition = await queryInterface.describeTable("vouchers");
      if (!tableDefinition.attachmentUrl) {
        await queryInterface.addColumn("vouchers", "attachmentUrl", {
          type: Sequelize.STRING,
          allowNull: true,
        });
      }
    }
  },
};


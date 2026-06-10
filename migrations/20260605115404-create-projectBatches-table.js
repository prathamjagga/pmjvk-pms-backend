"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("projectBatches");
    if (!tableExists) {
      await queryInterface.createTable("projectBatches", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        stateId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        financialYearStart: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        slug: {
          type: Sequelize.STRING(12),
          allowNull: true,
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

  async down(queryInterface) {
    const tableExists = await queryInterface.tableExists("projectBatches");
    if (tableExists) {
      await queryInterface.dropTable("projectBatches");
    }
  },
};

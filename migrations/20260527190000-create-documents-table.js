"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("documents");
    if (!tableExists) {
      await queryInterface.createTable("documents", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        documentType: {
          type: Sequelize.STRING(255),
          allowNull: true,
        },
        entityType: {
          type: Sequelize.STRING(50),
          allowNull: false,
        },
        entityId: {
          type: Sequelize.STRING(15),
          allowNull: false,
        },
        signerName: {
          type: Sequelize.STRING(255),
          allowNull: true,
        },
        signerDesignation: {
          type: Sequelize.STRING(255),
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
    const tableExists = await queryInterface.tableExists("documents");
    if (tableExists) {
      await queryInterface.dropTable("documents");
    }
  },
};

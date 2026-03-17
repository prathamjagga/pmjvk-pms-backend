"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("attachments");
    if (!tableExists) {
      await queryInterface.createTable("attachments", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        entityId: {
          type: Sequelize.STRING(15),
          allowNull: false,
        },
        entityType: {
          type: Sequelize.STRING(50),
          allowNull: false,
        },
        attachmentType: {
          type: Sequelize.STRING(50),
          allowNull: true,
        },
        name: {
          type: Sequelize.STRING(255),
          allowNull: true,
        },
        path: {
          type: Sequelize.TEXT,
          allowNull: false,
        },
        createdBy: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        updatedBy: {
          type: Sequelize.STRING(15),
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

    // Add index on entityId and entityType for better query performance
    const indexes = await queryInterface.showIndex("attachments");
    const indexExists = indexes.some(idx => idx.name === "attachments_entity_idx");
    if (!indexExists) {
      await queryInterface.addIndex("attachments", ["entityId", "entityType"], {
        name: "attachments_entity_idx",
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("attachments");
    if (tableExists) {
      const indexes = await queryInterface.showIndex("attachments");
      const indexExists = indexes.some(idx => idx.name === "attachments_entity_idx");
      if (indexExists) {
        await queryInterface.removeIndex("attachments", "attachments_entity_idx");
      }
      await queryInterface.dropTable("attachments");
    }
  },
};

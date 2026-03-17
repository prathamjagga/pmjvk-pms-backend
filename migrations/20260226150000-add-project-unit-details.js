"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Create projectUnitDetails table
    await queryInterface.createTable("projectUnitDetails", {
      Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },

      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projects",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      // Unit-level location / classification
      areaTypeId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "areaTypes",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      blockId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "blocks",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },

      // Basic unit info (mirrors some project fields at unit level)
      pincode: { type: Sequelize.INTEGER, allowNull: true },
      titleOrProjectName: { type: Sequelize.STRING(255), allowNull: true },
      departmentName: { type: Sequelize.STRING, allowNull: true },
      address: { type: Sequelize.TEXT, allowNull: true },

      // Cost and duration for the unit
      unitCost: { type: Sequelize.FLOAT, allowNull: true },
      projectDurationMonths: { type: Sequelize.INTEGER, allowNull: true },

      // Audit
      createdBy: { type: Sequelize.STRING(15), allowNull: true },
      updatedBy: { type: Sequelize.STRING(15), allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") },
    });

    // 2. Remove unit-specific columns from projects table
    const tableInfo = await queryInterface.describeTable('projects');
    if (tableInfo.areaTypeId) {
      await queryInterface.removeColumn("projects", "areaTypeId");
    }
    if (tableInfo.blockId) {
      await queryInterface.removeColumn("projects", "blockId");
    }
    if (tableInfo.unitCost) {
      await queryInterface.removeColumn("projects", "unitCost");
    }
    if (tableInfo.projectDurationMonths) {
      await queryInterface.removeColumn("projects", "projectDurationMonths");
    }
  },

  async down(queryInterface, Sequelize) {
    // 1. Add removed columns back to projects table
    await queryInterface.addColumn("projects", "areaTypeId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "areaTypes",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await queryInterface.addColumn("projects", "blockId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "blocks",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await queryInterface.addColumn("projects", "unitCost", {
      type: Sequelize.FLOAT,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "projectDurationMonths", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    // 2. Drop projectUnitDetails table
    await queryInterface.dropTable("projectUnitDetails");
  },
};


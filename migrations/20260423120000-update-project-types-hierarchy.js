"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const checkAndAddColumn = async (tableName, columnName, columnDefinition) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    const checkAndRemoveColumn = async (tableName, columnName) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (tableInfo[columnName]) {
        await queryInterface.removeColumn(tableName, columnName);
      }
    };

    // 1. projectTypes table: Add column pqProjectTypeId
    await checkAndAddColumn("projectTypes", "pqProjectTypeId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "pqProjectTypes",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    // 2. pqProjectTypes table: Add column sectorId, Drop column projectTypeId
    await checkAndAddColumn("pqProjectTypes", "sectorId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "sectors",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
    await checkAndRemoveColumn("pqProjectTypes", "projectTypeId");

    // 3. projectSubTypes table: Drop column pqProjectTypeId, Add column projectTypeId
    await checkAndRemoveColumn("projectSubTypes", "pqProjectTypeId");
    await checkAndAddColumn("projectSubTypes", "projectTypeId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "projectTypes",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  },

  down: async (queryInterface, Sequelize) => {
    const checkAndAddColumn = async (tableName, columnName, columnDefinition) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    const checkAndRemoveColumn = async (tableName, columnName) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (tableInfo[columnName]) {
        await queryInterface.removeColumn(tableName, columnName);
      }
    };

    // Reverse changes in projectSubTypes
    await checkAndRemoveColumn("projectSubTypes", "projectTypeId");
    await checkAndAddColumn("projectSubTypes", "pqProjectTypeId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "pqProjectTypes",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    // Reverse changes in pqProjectTypes
    await checkAndAddColumn("pqProjectTypes", "projectTypeId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "projectTypes",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
    await checkAndRemoveColumn("pqProjectTypes", "sectorId");

    // Reverse changes in projectTypes
    await checkAndRemoveColumn("projectTypes", "pqProjectTypeId");
  },
};

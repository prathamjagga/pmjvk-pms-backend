"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const checkAndAddColumn = async (tableName, columnName, columnDefinition) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    await checkAndAddColumn("projects", "blockId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "blocks",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await checkAndAddColumn("projects", "stateId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "states",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  },

  async down(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable("projects");
    if (tableInfo.blockId) {
      await queryInterface.removeColumn("projects", "blockId");
    }
    if (tableInfo.stateId) {
      await queryInterface.removeColumn("projects", "stateId");
    }
  },
};

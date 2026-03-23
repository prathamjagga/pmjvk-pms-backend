"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableNames = await queryInterface.showAllTables();
    const tableName = "motherSanction";
    const tableColumns = {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      stateId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "states",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      sanctionNumber: {
        type: Sequelize.STRING(100),
        allowNull: false,
      },
      financialYear: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "financialYears",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      releaseDate: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      amountAllocated: {
        type: Sequelize.DOUBLE,
        allowNull: true,
      },
      amountRemaining: {
        type: Sequelize.DOUBLE,
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    };

    if (!tableNames.includes(tableName)) {
      await queryInterface.createTable(tableName, tableColumns);
    } else {
      const tableDefinition = await queryInterface.describeTable(tableName);
      for (const [columnName, columnDefinition] of Object.entries(tableColumns)) {
        if (!tableDefinition[columnName]) {
          await queryInterface.addColumn(tableName, columnName, columnDefinition);
        }
      }
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("motherSanction");
  },
};

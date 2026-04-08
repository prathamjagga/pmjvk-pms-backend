"use strict";
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("pfmsFinancialDetails", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      rowId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "pfmsData",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "projects",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      amount: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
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
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("pfmsFinancialDetails");
  },
};

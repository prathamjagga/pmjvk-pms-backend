"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("projectContractorBankDetails", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        unique: true,
        references: {
          model: "projects",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      contractorName: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      bankName: {
        type: Sequelize.STRING(300),
        allowNull: true,
      },
      ifscCode: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      branchName: {
        type: Sequelize.STRING(200),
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
  },

  async down(queryInterface) {
    await queryInterface.dropTable("projectContractorBankDetails");
  },
};


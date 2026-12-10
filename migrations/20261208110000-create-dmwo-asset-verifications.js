"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("dmwoAssetVerifications", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      unitId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "projectUnitDetails", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      answers: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: {},
      },
      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "DRAFT",
      },
      declarationConfirmed: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      submittedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      submittedBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "users", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.addIndex("dmwoAssetVerifications", ["unitId"], {
      unique: true,
      name: "uq_dmwo_asset_verifications_unit_id",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("dmwoAssetVerifications");
  },
};

"use strict";

const { any } = require("zod");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("dmwoResponses", {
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
      tool1Submitted: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tool2Submitted: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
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

    await queryInterface.addIndex("dmwoResponses", ["unitId"], {
      unique: true,
      name: "uq_dmwo_responses_unit_id",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("dmwoResponses");
  },
};

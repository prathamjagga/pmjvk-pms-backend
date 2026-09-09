"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tpqc_main_headings", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },

      questionnaireId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "tpqc_questionnaires",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      headingName: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },

      displayOrder: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },

      isActive: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },

      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },

      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.addIndex(
      "tpqc_main_headings",
      ["questionnaireId"],
      {
        name: "idx_tpqc_heading_questionnaire",
      }
    );

    await queryInterface.addIndex(
      "tpqc_main_headings",
      ["questionnaireId", "displayOrder"],
      {
        name: "idx_tpqc_heading_order",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tpqc_main_headings");
  },
};
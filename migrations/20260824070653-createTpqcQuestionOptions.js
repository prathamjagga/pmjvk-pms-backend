"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tpqc_question_options", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },

      questionId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "tpqc_questions",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      optionValue: {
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
      "tpqc_question_options",
      ["questionId"],
      {
        name: "idx_tpqc_option_question",
      }
    );

    await queryInterface.addIndex(
      "tpqc_question_options",
      ["questionId", "displayOrder"],
      {
        name: "idx_tpqc_option_order",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tpqc_question_options");
  },
};
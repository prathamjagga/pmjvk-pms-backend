"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tpqc_questions", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },

      headingId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "tpqc_main_headings",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },

      questionText: {
        type: Sequelize.TEXT,
        allowNull: false,
      },

      questionType: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },

      isMandatory: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },

      applicableRole: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "ALL",
      },

      displayOrder: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },

      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "ACTIVE",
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
      "tpqc_questions",
      ["headingId"],
      {
        name: "idx_tpqc_question_heading",
      }
    );

    await queryInterface.addIndex(
      "tpqc_questions",
      ["applicableRole"],
      {
        name: "idx_tpqc_question_role",
      }
    );

    await queryInterface.addIndex(
      "tpqc_questions",
      ["headingId", "displayOrder"],
      {
        name: "idx_tpqc_question_order",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tpqc_questions");
  },
};
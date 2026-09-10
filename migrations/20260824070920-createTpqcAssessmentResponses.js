"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable(
      "tpqc_assessment_responses",
      {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },

        assessmentId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "tpqc_assessments",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
        },

        questionId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "tpqc_questions",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "RESTRICT",
        },

        responseText: {
          type: Sequelize.TEXT,
          allowNull: true,
        },

        responseInteger: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },

        responseBoolean: {
          type: Sequelize.BOOLEAN,
          allowNull: true,
        },

        selectedOptionId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: {
            model: "tpqc_question_options",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "RESTRICT",
        },

        noReason: {
          type: Sequelize.TEXT,
          allowNull: true,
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
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessment_responses",
      ["assessmentId"],
      {
        name: "idx_tpqc_response_assessment",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessment_responses",
      ["questionId"],
      {
        name: "idx_tpqc_response_question",
      }
    );

    /*
     * One question can have only one response
     * inside one assessment.
     */
    await queryInterface.addConstraint(
      "tpqc_assessment_responses",
      {
        fields: ["assessmentId", "questionId"],
        type: "unique",
        name: "uq_tpqc_assessment_question",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable(
      "tpqc_assessment_responses"
    );
  },
};
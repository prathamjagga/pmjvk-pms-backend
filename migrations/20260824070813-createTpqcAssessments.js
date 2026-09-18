"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tpqc_assessments", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },

      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projects",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      questionnaireId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "tpqc_questionnaires",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      userId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "users",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      role: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },

      assessmentDate: {
        type: Sequelize.DATEONLY,
        allowNull: false,
      },

      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "DRAFT",
      },

      submittedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },

      clientReferenceId: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },

      lastSyncedAt: {
        type: Sequelize.DATE,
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
    });

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["projectId"],
      {
        name: "idx_tpqc_assessment_project",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["userId"],
      {
        name: "idx_tpqc_assessment_user",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["questionnaireId"],
      {
        name: "idx_tpqc_assessment_questionnaire",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["userId", "status"],
      {
        name: "idx_tpqc_assessment_user_status",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["projectId", "userId", "questionnaireId"],
      {
        name: "idx_tpqc_assessment_lookup",
      }
    );

    await queryInterface.addIndex(
      "tpqc_assessments",
      ["clientReferenceId"],
      {
        name: "uq_tpqc_client_reference",
        unique: true,
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tpqc_assessments");
  },
};
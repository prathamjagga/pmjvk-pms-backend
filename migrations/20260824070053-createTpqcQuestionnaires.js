"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("tpqc_questionnaires", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },

      questionnaireName: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },

      sectorId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "sectors",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      // Archetype = existing projectSubTypes
      archetypeId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projectSubTypes",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      projectTypeId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projectTypes",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      unitCost: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: true,
      },

      version: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },

      status: {
        type: Sequelize.STRING(20),
        allowNull: false,
        defaultValue: "DRAFT",
      },

      createdBy: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "users",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },

      publishedAt: {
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
      "tpqc_questionnaires",
      ["sectorId", "projectTypeId", "archetypeId", "status"],
      {
        name: "idx_tpqc_questionnaire_mapping",
      }
    );

    await queryInterface.addIndex(
      "tpqc_questionnaires",
      ["createdBy"],
      {
        name: "idx_tpqc_questionnaire_created_by",
      }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("tpqc_questionnaires");
  },
};
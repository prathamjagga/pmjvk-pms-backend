"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.createTable(
        "projectMajorInitiativeTypes",
        {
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
            onDelete: "CASCADE",
          },
          majorInitiativeTypeId: {
            type: Sequelize.STRING(15),
            allowNull: false,
            references: {
              model: "majorInitiativeTypes",
              key: "Id",
            },
            onUpdate: "CASCADE",
            onDelete: "CASCADE",
          },
          createdAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.literal("NOW()"),
          },
          updatedAt: {
            allowNull: false,
            type: Sequelize.DATE,
            defaultValue: Sequelize.literal("NOW()"),
          },
        },
        { transaction }
      );

      await queryInterface.addIndex(
        "projectMajorInitiativeTypes",
        ["projectId", "majorInitiativeTypeId"],
        {
          unique: true,
          name: "project_major_initiative_types_project_type_unique",
          transaction,
        }
      );

      await queryInterface.removeColumn("projects", "majorInitiativeTypeIds", {
        transaction,
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await queryInterface.addColumn(
        "projects",
        "majorInitiativeTypeIds",
        {
          type: Sequelize.ARRAY(Sequelize.STRING(15)),
          allowNull: true,
          defaultValue: [],
        },
        { transaction }
      );

      await queryInterface.dropTable("projectMajorInitiativeTypes", {
        transaction,
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};

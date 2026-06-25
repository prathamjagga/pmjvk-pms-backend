"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const tableDefinition = await queryInterface.describeTable("projects", {
        transaction,
      });

      if (!tableDefinition.isPmjvk) {
        await queryInterface.addColumn(
          "projects",
          "isPmjvk",
          {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 0,
          },
          { transaction }
        );
      }

      await queryInterface.sequelize.query(
        `UPDATE "projects" SET "isPmjvk" = 0`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `
        UPDATE "projects" p
        SET "isPmjvk" = 1
        FROM "financialYears" fy
        WHERE fy."Id" = p."yearApproval"
          AND fy."startYear" > 2017
        `,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const tableDefinition = await queryInterface.describeTable("projects", {
        transaction,
      });

      if (tableDefinition.isPmjvk) {
        await queryInterface.removeColumn("projects", "isPmjvk", {
          transaction,
        });
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};

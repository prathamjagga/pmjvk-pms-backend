"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const columns = await queryInterface.describeTable("projectUnitDetails", {
        transaction,
      });

      if (!columns.gatishaktifetch) {
        await queryInterface.addColumn(
          "projectUnitDetails",
          "gatishaktifetch",
          {
            type: Sequelize.INTEGER,
            allowNull: true,
          },
          { transaction }
        );
      }

      if (!columns.datatime) {
        await queryInterface.addColumn(
          "projectUnitDetails",
          "datatime",
          {
            type: Sequelize.DATE,
            allowNull: true,
          },
          { transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const columns = await queryInterface.describeTable("projectUnitDetails", {
        transaction,
      });

      if (columns.datatime) {
        await queryInterface.removeColumn("projectUnitDetails", "datatime", {
          transaction,
        });
      }

      if (columns.gatishaktifetch) {
        await queryInterface.removeColumn(
          "projectUnitDetails",
          "gatishaktifetch",
          { transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};

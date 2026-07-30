"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectUnitDetails"
    );

    if (!tableDefinition.topupShare) {
      await queryInterface.addColumn("projectUnitDetails", "topupShare", {
        type: Sequelize.DOUBLE,
        allowNull: true,
        defaultValue: 0,
      });
    }

    await queryInterface.sequelize.query(
      `UPDATE "projectUnitDetails" SET "topupShare" = 0 WHERE "topupShare" IS NULL`
    );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectUnitDetails"
    );

    if (tableDefinition.topupShare) {
      await queryInterface.removeColumn("projectUnitDetails", "topupShare");
    }
  },
};

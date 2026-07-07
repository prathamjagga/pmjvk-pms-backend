"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("userProjects");

    if (!tableDefinition.isFunctional) {
      await queryInterface.addColumn("userProjects", "isFunctional", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    // await queryInterface.sequelize.query(
    //   `UPDATE "userProjects" SET "isActive" = true WHERE "isActive" IS DISTINCT FROM true`
    // );
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("userProjects");

    if (tableDefinition.isActive) {
      await queryInterface.removeColumn("userProjects", "isFunctional");
    }
  },
};

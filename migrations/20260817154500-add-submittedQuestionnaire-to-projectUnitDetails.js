"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable(
      "projectUnitDetails"
    );

    if (!tableDefinition.submittedQuestionnaire) {
      await queryInterface.addColumn("projectUnitDetails", "submittedQuestionnaire", {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: Sequelize.literal("'{}'::jsonb"),
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable(
      "projectUnitDetails"
    );

    if (tableDefinition.submittedQuestionnaire) {
      await queryInterface.removeColumn(
        "projectUnitDetails",
        "submittedQuestionnaire"
      );
    }
  },
};

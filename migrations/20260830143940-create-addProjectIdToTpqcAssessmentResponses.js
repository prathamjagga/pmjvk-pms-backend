"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable(
      "tpqc_assessment_responses"
    );

    if (!table.projectId) {
      await queryInterface.addColumn(
        "tpqc_assessment_responses",
        "projectId",
        {
          type: Sequelize.STRING(15),
          allowNull: true,
        }
      );
    }

    try {
      await queryInterface.addIndex(
        "tpqc_assessment_responses",
        ["projectId"],
        {
          name: "idxTpqcAssessmentResponsesProjectId",
        }
      );
    } catch (error) {
      if (
        !error.message ||
        !error.message
          .toLowerCase()
          .includes("already exists")
      ) {
        throw error;
      }
    }
  },

  async down(queryInterface) {
    try {
      await queryInterface.removeIndex(
        "tpqc_assessment_responses",
        "idxTpqcAssessmentResponsesProjectId"
      );
    } catch (error) {
      // Ignore if index does not exist
    }

    const table = await queryInterface.describeTable(
      "tpqc_assessment_responses"
    );

    if (table.projectId) {
      await queryInterface.removeColumn(
        "tpqc_assessment_responses",
        "projectId"
      );
    }
  },
};
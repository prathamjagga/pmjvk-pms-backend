"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (!tableDefinition.completeHandoverOfficialRecord) {
      await queryInterface.addColumn("nirdprResponses", "completeHandoverOfficialRecord", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (!tableDefinition.completeHandoverCompletionDate) {
      await queryInterface.addColumn("nirdprResponses", "completeHandoverCompletionDate", {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }

    if (!tableDefinition.operationalFunctionalOfficialRecord) {
      await queryInterface.addColumn("nirdprResponses", "operationalFunctionalOfficialRecord", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (!tableDefinition.responsibleDepartmentStatusSourceDocumentsChecked) {
      await queryInterface.addColumn("nirdprResponses", "responsibleDepartmentStatusSourceDocumentsChecked", {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (tableDefinition.completeHandoverCompletionDate) {
      await queryInterface.removeColumn("nirdprResponses", "completeHandoverCompletionDate");
    }

    if (tableDefinition.completeHandoverOfficialRecord) {
      await queryInterface.removeColumn("nirdprResponses", "completeHandoverOfficialRecord");
    }

    if (tableDefinition.operationalFunctionalOfficialRecord) {
      await queryInterface.removeColumn("nirdprResponses", "operationalFunctionalOfficialRecord");
    }
    if (tableDefinition.responsibleDepartmentStatusSourceDocumentsChecked) {
      await queryInterface.removeColumn("nirdprResponses", "responsibleDepartmentStatusSourceDocumentsChecked");
    }
  },
};

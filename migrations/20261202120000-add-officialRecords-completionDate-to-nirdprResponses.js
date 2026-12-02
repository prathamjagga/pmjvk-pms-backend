"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (!tableDefinition.officialRecords) {
      await queryInterface.addColumn("nirdprResponses", "officialRecords", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (!tableDefinition.completionDate) {
      await queryInterface.addColumn("nirdprResponses", "completionDate", {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (tableDefinition.completionDate) {
      await queryInterface.removeColumn("nirdprResponses", "completionDate");
    }

    if (tableDefinition.officialRecords) {
      await queryInterface.removeColumn("nirdprResponses", "officialRecords");
    }
  },
};

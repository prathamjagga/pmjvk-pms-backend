"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (!tableDefinition.tool1Submitted) {
      await queryInterface.addColumn("nirdprResponses", "tool1Submitted", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!tableDefinition.tool2Submitted) {
      await queryInterface.addColumn("nirdprResponses", "tool2Submitted", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("nirdprResponses");

    if (tableDefinition.tool2Submitted) {
      await queryInterface.removeColumn("nirdprResponses", "tool2Submitted");
    }

    if (tableDefinition.tool1Submitted) {
      await queryInterface.removeColumn("nirdprResponses", "tool1Submitted");
    }
  },
};

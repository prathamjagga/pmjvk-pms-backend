"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (!tableDefinition.hasActivePostSnaUc) {
      await queryInterface.addColumn("projects", "hasActivePostSnaUc", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("projects");

    if (tableDefinition.hasActivePostSnaUc) {
      await queryInterface.removeColumn("projects", "hasActivePostSnaUc");
    }
  },
};

"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const landDetailsDefinition = await queryInterface.describeTable(
      "projectLandDetails"
    );

    if (!landDetailsDefinition.landOwnedBy) {
      await queryInterface.addColumn("projectLandDetails", "landOwnedBy", {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }
    if (!landDetailsDefinition.isFreeFromEncumrance) {
      await queryInterface.addColumn(
        "projectLandDetails",
        "isFreeFromEncumrance",
        {
          type: Sequelize.BOOLEAN,
          allowNull: true,
        }
      );
    }
    if (!landDetailsDefinition.isDisputedLand) {
      await queryInterface.addColumn("projectLandDetails", "isDisputedLand", {
        type: Sequelize.BOOLEAN,
        allowNull: true,
      });
    }

    const projectsDefinition = await queryInterface.describeTable("projects");

    if (!projectsDefinition.projectEndDate) {
      await queryInterface.addColumn("projects", "projectEndDate", {
        type: Sequelize.DATEONLY,
        allowNull: true,
      });
    }
    if (!projectsDefinition.otherInfoJson) {
      await queryInterface.addColumn("projects", "otherInfoJson", {
        type: Sequelize.JSON,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const projectsDefinition = await queryInterface.describeTable("projects");

    if (projectsDefinition.otherInfoJson) {
      await queryInterface.removeColumn("projects", "otherInfoJson");
    }
    if (projectsDefinition.projectEndDate) {
      await queryInterface.removeColumn("projects", "projectEndDate");
    }

    const landDetailsDefinition = await queryInterface.describeTable(
      "projectLandDetails"
    );

    if (landDetailsDefinition.isDisputedLand) {
      await queryInterface.removeColumn("projectLandDetails", "isDisputedLand");
    }
    if (landDetailsDefinition.isFreeFromEncumrance) {
      await queryInterface.removeColumn(
        "projectLandDetails",
        "isFreeFromEncumrance"
      );
    }
    if (landDetailsDefinition.landOwnedBy) {
      await queryInterface.removeColumn("projectLandDetails", "landOwnedBy");
    }
  },
};

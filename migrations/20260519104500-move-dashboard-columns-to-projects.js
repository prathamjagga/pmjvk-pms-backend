"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Remove columns from projectUnitDetails
    const tableInfoUnit = await queryInterface.describeTable("projectUnitDetails");
    if (tableInfoUnit["number_of_units"]) {
      await queryInterface.removeColumn("projectUnitDetails", "number_of_units");
    }
    if (tableInfoUnit["completed_not_functional_units"]) {
      await queryInterface.removeColumn("projectUnitDetails", "completed_not_functional_units");
    }
    if (tableInfoUnit["completed_functional_units"]) {
      await queryInterface.removeColumn("projectUnitDetails", "completed_functional_units");
    }
    if (tableInfoUnit["unit_dropped"]) {
      await queryInterface.removeColumn("projectUnitDetails", "unit_dropped");
    }

    // 2. Add columns to projects in camelCase
    const tableInfoProjects = await queryInterface.describeTable("projects");
    if (!tableInfoProjects["numberOfUnits"]) {
      await queryInterface.addColumn("projects", "numberOfUnits", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoProjects["completedNotFunctionalUnits"]) {
      await queryInterface.addColumn("projects", "completedNotFunctionalUnits", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoProjects["completedFunctionalUnits"]) {
      await queryInterface.addColumn("projects", "completedFunctionalUnits", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoProjects["unitDropped"]) {
      await queryInterface.addColumn("projects", "unitDropped", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    // 1. Remove columns from projects
    const tableInfoProjects = await queryInterface.describeTable("projects");
    if (tableInfoProjects["numberOfUnits"]) {
      await queryInterface.removeColumn("projects", "numberOfUnits");
    }
    if (tableInfoProjects["completedNotFunctionalUnits"]) {
      await queryInterface.removeColumn("projects", "completedNotFunctionalUnits");
    }
    if (tableInfoProjects["completedFunctionalUnits"]) {
      await queryInterface.removeColumn("projects", "completedFunctionalUnits");
    }
    if (tableInfoProjects["unitDropped"]) {
      await queryInterface.removeColumn("projects", "unitDropped");
    }

    // 2. Add back columns to projectUnitDetails
    const tableInfoUnit = await queryInterface.describeTable("projectUnitDetails");
    if (!tableInfoUnit["number_of_units"]) {
      await queryInterface.addColumn("projectUnitDetails", "number_of_units", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoUnit["completed_not_functional_units"]) {
      await queryInterface.addColumn("projectUnitDetails", "completed_not_functional_units", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoUnit["completed_functional_units"]) {
      await queryInterface.addColumn("projectUnitDetails", "completed_functional_units", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!tableInfoUnit["unit_dropped"]) {
      await queryInterface.addColumn("projectUnitDetails", "unit_dropped", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },
};

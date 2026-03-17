"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex("projects");
    const indexExists = indexes.some(idx => idx.name === "projects_project_unique_id_unique");
    
    if (!indexExists) {
      await queryInterface.addIndex("projects", ["projectUniqueId"], {
        unique: true,
        name: "projects_project_unique_id_unique",
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex("projects");
    const indexExists = indexes.some(idx => idx.name === "projects_project_unique_id_unique");

    if (indexExists) {
      await queryInterface.removeIndex(
        "projects",
        "projects_project_unique_id_unique"
      );
    }
  },
};

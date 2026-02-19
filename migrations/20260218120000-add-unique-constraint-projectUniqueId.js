"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addIndex("projects", ["projectUniqueId"], {
      unique: true,
      name: "projects_project_unique_id_unique",
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeIndex(
      "projects",
      "projects_project_unique_id_unique"
    );
  },
};

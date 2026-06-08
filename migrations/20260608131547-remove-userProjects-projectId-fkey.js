"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.removeConstraint(
      "userProjects",
      "userProjects_projectId_fkey"
    );
  },

  async down(queryInterface) {
    await queryInterface.addConstraint("userProjects", {
      fields: ["projectId"],
      type: "foreign key",
      name: "userProjects_projectId_fkey",
      references: {
        table: "projectUnitDetails",
        field: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "CASCADE",
    });
  },
};

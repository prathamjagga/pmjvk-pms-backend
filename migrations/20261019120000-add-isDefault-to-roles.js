"use strict";

const DEFAULT_ROLE_NAMES = [
  "Ministry Admin",
  "Cubastion Admin",
  "Admin",
  "CGO( Central Government Organization)",
  "Line Ministry",
  "District Officer",
  "Ministry Agency",
  "State Officer",
  "Approver",
  "Checker",
  "Department",
  "Section Officer",
  "PAO",
  "CGO Field Officer",
  "CGO State Officer",
  "CGO District Officer",
  "State Agency",
  "District Agency",
  "Implementing Agency",
  "Field Officer",
  "TPQA",
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("roles", "isDefault", {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    for (const name of DEFAULT_ROLE_NAMES) {
      await queryInterface.bulkUpdate(
        "roles",
        { isDefault: true },
        { name }
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("roles", "isDefault");
  },
};

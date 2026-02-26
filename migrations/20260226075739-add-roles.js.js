"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("roles", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      name: {
        type: Sequelize.STRING(50),
        allowNull: false,
        unique: true,
        // e.g. "field-officer", "district-officer", "state-officer", "admin", "central-officer"
      },
      label: {
        type: Sequelize.STRING(50),
        allowNull: false,
        unique: true,
        // e.g. "Field Officer", "District Officer", "State Officer", "Admin", "Central Officer"
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("roles");
  },
};

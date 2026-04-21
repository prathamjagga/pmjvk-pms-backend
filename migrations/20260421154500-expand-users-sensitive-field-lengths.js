"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    if (tableDescription.firstName) {
      await queryInterface.changeColumn("users", "firstName", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }

    if (tableDescription.lastName) {
      await queryInterface.changeColumn("users", "lastName", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }

    if (tableDescription.username) {
      await queryInterface.changeColumn("users", "username", {
        type: Sequelize.STRING(255),
        allowNull: true,
        unique: true,
      });
    }

    if (tableDescription.phoneNumber) {
      await queryInterface.changeColumn("users", "phoneNumber", {
        type: Sequelize.STRING(255),
        allowNull: false,
        unique: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    if (tableDescription.firstName) {
      await queryInterface.changeColumn("users", "firstName", {
        type: Sequelize.STRING(30),
        allowNull: true,
      });
    }

    if (tableDescription.lastName) {
      await queryInterface.changeColumn("users", "lastName", {
        type: Sequelize.STRING(30),
        allowNull: true,
      });
    }

    if (tableDescription.username) {
      await queryInterface.changeColumn("users", "username", {
        type: Sequelize.STRING(30),
        allowNull: true,
        unique: true,
      });
    }

    if (tableDescription.phoneNumber) {
      await queryInterface.changeColumn("users", "phoneNumber", {
        type: Sequelize.STRING(15),
        allowNull: false,
        unique: true,
      });
    }
  },
};

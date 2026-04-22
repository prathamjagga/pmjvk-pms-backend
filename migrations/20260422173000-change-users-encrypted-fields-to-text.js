"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    if (tableDescription.username) {
      await queryInterface.changeColumn("users", "username", {
        type: Sequelize.TEXT,
        allowNull: true,
        unique: true,
      });
    }

    if (tableDescription.email) {
      await queryInterface.changeColumn("users", "email", {
        type: Sequelize.TEXT,
        allowNull: true,
        unique: true,
      });
    }

    if (tableDescription.phoneNumber) {
      await queryInterface.changeColumn("users", "phoneNumber", {
        type: Sequelize.TEXT,
        allowNull: false,
        unique: true,
      });
    }

    if (tableDescription.firstName) {
      await queryInterface.changeColumn("users", "firstName", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (tableDescription.lastName) {
      await queryInterface.changeColumn("users", "lastName", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (tableDescription.name) {
      await queryInterface.changeColumn("users", "name", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (tableDescription.profilePath) {
      await queryInterface.changeColumn("users", "profilePath", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    if (tableDescription.username) {
      await queryInterface.changeColumn("users", "username", {
        type: Sequelize.STRING(255),
        allowNull: true,
        unique: true,
      });
    }

    if (tableDescription.email) {
      await queryInterface.changeColumn("users", "email", {
        type: Sequelize.STRING(150),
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

    if (tableDescription.name) {
      await queryInterface.changeColumn("users", "name", {
        type: Sequelize.STRING(150),
        allowNull: true,
      });
    }

    if (tableDescription.profilePath) {
      await queryInterface.changeColumn("users", "profilePath", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },
};

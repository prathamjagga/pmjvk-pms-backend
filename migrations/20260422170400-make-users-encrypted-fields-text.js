"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn("users", "username", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "email", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "phoneNumber", {
      type: Sequelize.TEXT,
      allowNull: false,
    });

    await queryInterface.changeColumn("users", "firstName", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "lastName", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "name", {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "profilePath", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn("users", "username", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "email", {
      type: Sequelize.STRING(150),
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "phoneNumber", {
      type: Sequelize.STRING(255),
      allowNull: false,
    });

    await queryInterface.changeColumn("users", "firstName", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "lastName", {
      type: Sequelize.STRING(255),
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "name", {
      type: Sequelize.STRING(150),
      allowNull: true,
    });

    await queryInterface.changeColumn("users", "profilePath", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  },
};

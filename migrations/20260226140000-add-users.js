"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Drop dependent tables first
    await queryInterface.dropTable("userProjects", { cascade: true });
    // Drop the existing users table to re-create it with the correct column order
    await queryInterface.dropTable("users", { cascade: true });

    // Re-create the users table with the desired column order
    await queryInterface.createTable("users", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      firstName: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      lastName: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      email: {
        type: Sequelize.STRING(150),
        allowNull: true,
        unique: true,
      },
      phoneNumber: {
        type: Sequelize.STRING(15),
        allowNull: false,
        unique: true,
      },
      mobile: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      passwordHash: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      roleId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "roles", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      stateId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "states", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      districtId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "districts", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      blockId: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "blocks", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      profilePath: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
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

    // Re-create the userProjects table
    await queryInterface.createTable("userProjects", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "users", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "projects", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      status: {
        type: Sequelize.STRING(25),
        defaultValue: "ASSIGNED",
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
    // This down migration is destructive and will remove the new users table.
    // A more robust down migration would restore the previous state.
    await queryInterface.dropTable("userProjects");
    await queryInterface.dropTable("users");
  },
};

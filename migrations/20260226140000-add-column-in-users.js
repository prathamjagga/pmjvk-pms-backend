"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    // 0. Ensure 'name' column exists (Missing in current DB state)
    if (!tableDescription.name) {
      await queryInterface.addColumn("users", "name", {
        type: Sequelize.STRING(150),
        allowNull: true,
      });
    }

    // 1. Add Auth Fields
    if (!tableDescription.roleId) {
      await queryInterface.addColumn("users", "roleId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "roles",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    if (!tableDescription.email) {
      await queryInterface.addColumn("users", "email", {
        type: Sequelize.STRING(150),
        allowNull: true,
        unique: true,
      });
    }

    if (!tableDescription.passwordHash) {
      await queryInterface.addColumn("users", "passwordHash", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
    }

    // 2. Add Profile Fields
    if (!tableDescription.firstName) {
      await queryInterface.addColumn("users", "firstName", {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }

    if (!tableDescription.lastName) {
      await queryInterface.addColumn("users", "lastName", {
        type: Sequelize.STRING(100),
        allowNull: true,
      });
    }

    if (!tableDescription.mobile) {
      await queryInterface.addColumn("users", "mobile", {
        type: Sequelize.STRING(15),
        allowNull: true,
        unique: false,
      });
    }

    // 3. Add Location Fields
    if (!tableDescription.stateId) {
      await queryInterface.addColumn("users", "stateId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "states",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    if (!tableDescription.districtId) {
      await queryInterface.addColumn("users", "districtId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "districts",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    if (!tableDescription.blockId) {
      await queryInterface.addColumn("users", "blockId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "blocks",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    if (!tableDescription.profilePath) {
      await queryInterface.addColumn("users", "profilePath", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const tableDescription = await queryInterface.describeTable("users");

    // Remove location fields
    if (tableDescription.blockId) {
      await queryInterface.removeColumn("users", "blockId");
    }
    if (tableDescription.districtId) {
      await queryInterface.removeColumn("users", "districtId");
    }
    if (tableDescription.stateId) {
      await queryInterface.removeColumn("users", "stateId");
    }

    // Remove profile fields
    if (tableDescription.profilePath) {
      await queryInterface.removeColumn("users", "profilePath");
    }
    if (tableDescription.mobile) {
      await queryInterface.removeColumn("users", "mobile");
    }
    if (tableDescription.lastName) {
      await queryInterface.removeColumn("users", "lastName");
    }
    if (tableDescription.firstName) {
      await queryInterface.removeColumn("users", "firstName");
    }

    // Remove auth fields
    if (tableDescription.passwordHash) {
      await queryInterface.removeColumn("users", "passwordHash");
    }
    if (tableDescription.email) {
      await queryInterface.removeColumn("users", "email");
    }
    if (tableDescription.roleId) {
      await queryInterface.removeColumn("users", "roleId");
    }

  },
};

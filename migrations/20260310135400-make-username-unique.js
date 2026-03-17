"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const indexes = await queryInterface.showIndex("users");
    const indexExists = indexes.some(idx => idx.name === "users_username_unique");
    
    if (!indexExists) {
      // Add a unique index on username in users table
      await queryInterface.addIndex("users", ["username"], {
        name: "users_username_unique",
        unique: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    // Remove the unique index on username
    await queryInterface.removeIndex("users", "users_username_unique");
  },
};


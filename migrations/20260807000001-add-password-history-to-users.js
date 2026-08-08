"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn("users", "passwordHistory", {
      type: Sequelize.JSONB,
      allowNull: true,
      defaultValue: null,
      comment: "Stores last 5 bcrypt password hashes to prevent reuse",
    });
  },
  down: async (queryInterface) => {
    await queryInterface.removeColumn("users", "passwordHistory");
  },
};

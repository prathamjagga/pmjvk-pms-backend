"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("projects", "contractorId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "contractors",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("projects", "contractorId");
  },
};


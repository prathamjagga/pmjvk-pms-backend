"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("projectUnitDetails", "districtId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "districts",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await queryInterface.addColumn("projectUnitDetails", "stateId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      references: {
        model: "states",
        key: "Id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("projectUnitDetails", "stateId");
    await queryInterface.removeColumn("projectUnitDetails", "districtId");
  },
};

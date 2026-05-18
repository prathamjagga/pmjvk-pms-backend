"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("projectUnitDetails", "lat", {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "lng", {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true,
    });

    await queryInterface.removeColumn("projects", "lat");
    await queryInterface.removeColumn("projects", "lng");
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn("projects", "lat", {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true,
    });
    await queryInterface.addColumn("projects", "lng", {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true,
    });

    await queryInterface.removeColumn("projectUnitDetails", "lat");
    await queryInterface.removeColumn("projectUnitDetails", "lng");
  },
};

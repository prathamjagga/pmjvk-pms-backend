"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("majorInitiativeTypes", {
      Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
      name: { type: Sequelize.STRING, allowNull: false },
    });

    await queryInterface.bulkInsert("majorInitiativeTypes", [
      { Id: genrateUUI(), name: "BDP" },
      { Id: genrateUUI(), name: "PMO Monitored" },
      { Id: genrateUUI(), name: "100 Days" },
    ]);

    await queryInterface.addColumn("projects", "majorInitiativeTypeIds", {      type: Sequelize.ARRAY(Sequelize.STRING(15)),
      allowNull: true,
      defaultValue: [],
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("projects", "majorInitiativeTypeIds");
    await queryInterface.dropTable("majorInitiativeTypes");
  },
};

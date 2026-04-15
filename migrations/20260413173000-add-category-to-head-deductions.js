"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn("headDeductions", "category", {
      type: Sequelize.STRING(100),
      allowNull: true,
      comment: "Statutory, Contractual, PMJVK Rule, Technical, Financial etc.",
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn("headDeductions", "category");
  },
};

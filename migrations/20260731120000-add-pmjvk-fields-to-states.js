"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("states", "stateCategory", {
      type: Sequelize.STRING(30),
      allowNull: true,
      comment: "general | special_category | ut_with_legislature | ut_without_legislature",
    });

    await queryInterface.addColumn("states", "pmjvkSharingRatio", {
      type: Sequelize.STRING(10),
      allowNull: true,
      comment: "Centre:State ratio e.g. 60:40 | 90:10 | 100:0",
    });

    await queryInterface.addColumn("states", "pmjvkSlsCode", {
      type: Sequelize.STRING(150),
      allowNull: true,
      comment: "SNA SPARSH SLS code for PMJVK scheme",
    });

    await queryInterface.addColumn("states", "pmjvkBankName", {
      type: Sequelize.STRING(200),
      allowNull: true,
      defaultValue: "Reserve Bank of India",
      comment: "Bank name for RBI/SNA account",
    });

    await queryInterface.addColumn("states", "pmjvkBankAccount", {
      type: Sequelize.STRING(50),
      allowNull: true,
      comment: "Bank account number for PMJVK RBI account",
    });

    await queryInterface.addColumn("states", "pmjvkIfscCode", {
      type: Sequelize.STRING(20),
      allowNull: true,
      comment: "IFSC code for PMJVK RBI account",
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("states", "stateCategory");
    await queryInterface.removeColumn("states", "pmjvkSharingRatio");
    await queryInterface.removeColumn("states", "pmjvkSlsCode");
    await queryInterface.removeColumn("states", "pmjvkBankName");
    await queryInterface.removeColumn("states", "pmjvkBankAccount");
    await queryInterface.removeColumn("states", "pmjvkIfscCode");
  },
};

"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // Add milestoneId FK column
    await queryInterface.addColumn("vouchers", "milestoneId", {
      type: Sequelize.STRING(15),
      allowNull: true,
      after: "projectId",
    });

    // Change status default from 'Pending' to 'Draft'
    await queryInterface.changeColumn("vouchers", "status", {
      type: Sequelize.STRING(25),
      defaultValue: "Draft",
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.removeColumn("vouchers", "milestoneId");
    await queryInterface.changeColumn("vouchers", "status", {
      type: Sequelize.STRING(25),
      defaultValue: "Pending",
      allowNull: true,
    });
  },
};

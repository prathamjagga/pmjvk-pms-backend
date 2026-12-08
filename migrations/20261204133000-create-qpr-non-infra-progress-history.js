"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("qprNonInfraProgressHistory", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      notStarted: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      workStarted: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      completed: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      functional: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      updatedBy: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      updatedByName: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
    });

    await queryInterface.addIndex(
      "qprNonInfraProgressHistory",
      ["projectId", "updatedAt"],
      { name: "qpr_non_infra_progress_project_updated_at_idx" }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("qprNonInfraProgressHistory");
  },
};

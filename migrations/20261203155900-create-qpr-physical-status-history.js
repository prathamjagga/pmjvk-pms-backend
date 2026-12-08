"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("qprPhysicalStatusHistory", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      unitId: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      fromStatus: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      toStatus: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      changedBy: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      changedByName: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      changedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
    });

    await queryInterface.addIndex(
      "qprPhysicalStatusHistory",
      ["unitId", "changedAt"],
      { name: "qpr_physical_status_history_unit_changed_at_idx" }
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("qprPhysicalStatusHistory");
  },
};

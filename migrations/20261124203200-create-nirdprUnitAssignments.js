"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("nirdprUnitAssignments", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "users", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      projectUnitId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: { model: "projectUnitDetails", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      assignedBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: { model: "users", key: "Id" },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.addIndex("nirdprUnitAssignments", ["userId", "projectUnitId"], {
      unique: true,
      name: "uq_nirdpr_unit_assignments_user_unit",
    });
    await queryInterface.addIndex("nirdprUnitAssignments", ["projectUnitId"], {
      name: "idx_nirdpr_unit_assignments_unit",
    });
    await queryInterface.addIndex("nirdprUnitAssignments", ["userId"], {
      name: "idx_nirdpr_unit_assignments_user",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("nirdprUnitAssignments");
  },
};

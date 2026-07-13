"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("geotaggingEligibilityAssignmentLogs", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      actorId: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      action: {
        type: Sequelize.STRING(20),
        allowNull: false,
      },
      unitCount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      unitIds: {
        type: Sequelize.ARRAY(Sequelize.STRING(15)),
        allowNull: false,
        defaultValue: [],
      },
      reason: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      createdBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      updatedBy: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });

    await queryInterface.addIndex("geotaggingEligibilityAssignmentLogs", ["actorId"], {
      name: "geotagging_eligibility_assignment_logs_actor_id",
    });
    await queryInterface.addIndex("geotaggingEligibilityAssignmentLogs", ["createdAt"], {
      name: "geotagging_eligibility_assignment_logs_created_at",
    });
    await queryInterface.addIndex("geotaggingEligibilityAssignmentLogs", ["action"], {
      name: "geotagging_eligibility_assignment_logs_action",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("geotaggingEligibilityAssignmentLogs");
  },
};

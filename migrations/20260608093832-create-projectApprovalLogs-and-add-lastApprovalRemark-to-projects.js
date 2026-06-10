"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const logsTableExists = await queryInterface.tableExists("projectApprovalLogs");
    if (!logsTableExists) {
      await queryInterface.createTable("projectApprovalLogs", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        projectId: {
          type: Sequelize.STRING(15),
          allowNull: false,
        },
        action: {
          type: Sequelize.STRING(50),
          allowNull: false,
        },
        levelIndex: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        previousStatus: {
          type: Sequelize.STRING(50),
          allowNull: true,
        },
        newStatus: {
          type: Sequelize.STRING(50),
          allowNull: true,
        },
        remarks: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        actorId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        actorRoleId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        batchId: {
          type: Sequelize.STRING(15),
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
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }

    const projectsDefinition = await queryInterface.describeTable("projects");
    if (!projectsDefinition.lastRemark) {
      await queryInterface.addColumn("projects", "lastRemark", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }
    if (!projectsDefinition.financialPlanningEnabled) {
      await queryInterface.addColumn("projects", "financialPlanningEnabled", {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    const projectsDefinition = await queryInterface.describeTable("projects");
    if (projectsDefinition.financialPlanningEnabled) {
      await queryInterface.removeColumn("projects", "financialPlanningEnabled");
    }
    if (projectsDefinition.lastRemark) {
      await queryInterface.removeColumn("projects", "lastRemark");
    }

    const logsTableExists = await queryInterface.tableExists("projectApprovalLogs");
    if (logsTableExists) {
      await queryInterface.dropTable("projectApprovalLogs");
    }
  },
};

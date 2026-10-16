"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("proposalStatusLogs");
    if (tableExists) return;

    await queryInterface.createTable("proposalStatusLogs", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      proposalId: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      action: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      previousRefStatusId: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      newRefStatusId: {
        type: Sequelize.STRING(15),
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
      actorLevel: {
        type: Sequelize.STRING(30),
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

    await queryInterface.addIndex("proposalStatusLogs", ["proposalId"], {
      name: "proposal_status_logs_proposal_id",
    });
  },

  async down(queryInterface) {
    const tableExists = await queryInterface.tableExists("proposalStatusLogs");
    if (tableExists) {
      await queryInterface.dropTable("proposalStatusLogs");
    }
  },
};

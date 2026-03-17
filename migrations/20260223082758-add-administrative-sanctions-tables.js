'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const administrativeSanctionsTableExists = await queryInterface.tableExists("administrativeSanctions");
    if (!administrativeSanctionsTableExists) {
      await queryInterface.createTable("administrativeSanctions", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        sanctionDocumentPdfPath: {
          type: Sequelize.STRING,
          allowNull: true,
        },
        sanctionDate: {
          type: Sequelize.DATEONLY,
          allowNull: true,
        },
        sanctionAmount: {
          type: Sequelize.FLOAT,
          allowNull: true,
        },
        projectId: {
          type: Sequelize.STRING(15),
          allowNull: false,
          references: {
            model: "projects",
            key: "Id",
          },
          onUpdate: "CASCADE",
          onDelete: "CASCADE",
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

    const administrativeSanctionsApprovalsTableExists = await queryInterface.tableExists("administrative_sanctions_approvals");
    if (!administrativeSanctionsApprovalsTableExists) {
      await queryInterface.createTable("administrative_sanctions_approvals", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        approvalStatus: {
          type: Sequelize.STRING,
          allowNull: true,
        },
        remarks: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        approvedBy: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        approvedAt: {
          type: Sequelize.DATE,
          allowNull: true,
        },
        approvalDept: {
          type: Sequelize.STRING,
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
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable("administrative_sanctions_approvals");
    await queryInterface.dropTable("administrativeSanctions");
  },
};

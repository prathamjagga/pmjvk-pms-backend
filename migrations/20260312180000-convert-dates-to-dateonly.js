"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // projects
    await queryInterface.changeColumn("projects", "projectStartDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "expectedCompletionDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "ec_meeting_date", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // projectLandDetails
    await queryInterface.changeColumn("projectLandDetails", "likelyDatePendingLandAcq", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "scheduledStartDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "actualStartDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // projectTenderDetails
    await queryInterface.changeColumn("projectTenderDetails", "bidSubmnDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectTenderDetails", "bidOpeningData", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // projectFinancialDetails
    await queryInterface.changeColumn("projectFinancialDetails", "asOnDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // projectUnitDetails
    await queryInterface.changeColumn("projectUnitDetails", "expectedDateOfCompletion", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // projectMilestones
    await queryInterface.changeColumn("projectMilestones", "milestoneStartDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectMilestones", "milestoneTargetDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    // voucherApprovals
    await queryInterface.changeColumn("voucherApprovals", "actionDate", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // Revert back to DATE
    await queryInterface.changeColumn("projects", "projectStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "expectedCompletionDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projects", "ec_meeting_date", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("projectLandDetails", "likelyDatePendingLandAcq", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "scheduledStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectLandDetails", "actualStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("projectTenderDetails", "bidSubmnDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectTenderDetails", "bidOpeningData", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("projectFinancialDetails", "asOnDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("projectUnitDetails", "expectedDateOfCompletion", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("projectMilestones", "milestoneStartDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.changeColumn("projectMilestones", "milestoneTargetDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.changeColumn("voucherApprovals", "actionDate", {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },
};


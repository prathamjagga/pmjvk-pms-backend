"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    // Add legacy-mapped extra fields to projects table
    await queryInterface.addColumn("projects", "msdpItemsId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "refSubItemsId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "whetherNewProject", {
      type: Sequelize.INTEGER, // 1 = Yes, 2 = No (from legacy)
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "blockUrban", {
      type: Sequelize.INTEGER, // 1 = block, 2 = urban (from legacy)
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "whetherLandAvailable", {
      type: Sequelize.INTEGER, // 1 = Yes, 2 = No (from legacy)
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "refStatusId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "refStatusIdState", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn("projects", "refStatusIdAdmin", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    // Add extended per-unit fields to projectUnitDetails table
    await queryInterface.addColumn("projectUnitDetails", "autonomousDistrictCouncilsId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "municipalCorporationsId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "townId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "hqId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsCompleted", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsWorkInProgress", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsNotStarted", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsFunctional", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsCompletedNotFunctional", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsWorkCompletedPercentage", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "noOfUnitsTobedropped", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "stateOfWork", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "expectedDateOfCompletion", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "proposedUnitCostByState", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "proposedUnitCostByPmu", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "proposedUnitCostBySc", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "proposedUnitCostByMoma", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "whetherLandAvailable", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "isLandInPossession", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "annualPlan", {
      type: Sequelize.STRING(25),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "projectDuration", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "proposingDeptName", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "femaleCentricProjects", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "sharingRatio", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "stateRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "stateDeptRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "momaRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "pmuRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "apprisalRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "scRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "refStatusId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn("projectUnitDetails", "submittedBy", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    // Remove the extra fields from projects table
    await queryInterface.removeColumn("projects", "refStatusIdAdmin");
    await queryInterface.removeColumn("projects", "refStatusIdState");
    await queryInterface.removeColumn("projects", "refStatusId");
    await queryInterface.removeColumn("projects", "whetherLandAvailable");
    await queryInterface.removeColumn("projects", "blockUrban");
    await queryInterface.removeColumn("projects", "whetherNewProject");
    await queryInterface.removeColumn("projects", "refSubItemsId");
    await queryInterface.removeColumn("projects", "msdpItemsId");

    // Remove extended per-unit fields from projectUnitDetails table
    await queryInterface.removeColumn("projectUnitDetails", "submittedBy");
    await queryInterface.removeColumn("projectUnitDetails", "refStatusId");
    await queryInterface.removeColumn("projectUnitDetails", "scRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "apprisalRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "pmuRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "momaRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "stateDeptRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "stateRemarks");
    await queryInterface.removeColumn("projectUnitDetails", "sharingRatio");
    await queryInterface.removeColumn("projectUnitDetails", "femaleCentricProjects");
    await queryInterface.removeColumn("projectUnitDetails", "proposingDeptName");
    await queryInterface.removeColumn("projectUnitDetails", "projectDuration");
    await queryInterface.removeColumn("projectUnitDetails", "annualPlan");
    await queryInterface.removeColumn("projectUnitDetails", "isLandInPossession");
    await queryInterface.removeColumn("projectUnitDetails", "whetherLandAvailable");
    await queryInterface.removeColumn("projectUnitDetails", "proposedUnitCostByMoma");
    await queryInterface.removeColumn("projectUnitDetails", "proposedUnitCostBySc");
    await queryInterface.removeColumn("projectUnitDetails", "proposedUnitCostByPmu");
    await queryInterface.removeColumn("projectUnitDetails", "proposedUnitCostByState");
    await queryInterface.removeColumn("projectUnitDetails", "expectedDateOfCompletion");
    await queryInterface.removeColumn("projectUnitDetails", "stateOfWork");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsTobedropped");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsWorkCompletedPercentage");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsCompletedNotFunctional");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsFunctional");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsNotStarted");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsWorkInProgress");
    await queryInterface.removeColumn("projectUnitDetails", "noOfUnitsCompleted");
    await queryInterface.removeColumn("projectUnitDetails", "hqId");
    await queryInterface.removeColumn("projectUnitDetails", "townId");
    await queryInterface.removeColumn("projectUnitDetails", "municipalCorporationsId");
    await queryInterface.removeColumn("projectUnitDetails", "autonomousDistrictCouncilsId");
  },
};


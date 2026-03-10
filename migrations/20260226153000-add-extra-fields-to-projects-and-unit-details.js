"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const checkAndAddColumn = async (tableName, columnName, columnDefinition) => {
      const tableInfo = await queryInterface.describeTable(tableName);
      if (!tableInfo[columnName]) {
        await queryInterface.addColumn(tableName, columnName, columnDefinition);
      }
    };

    // Add legacy-mapped extra fields to projects table
    await checkAndAddColumn("projects", "msdpItemsId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await checkAndAddColumn("projects", "refSubItemsId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await checkAndAddColumn("projects", "whetherNewProject", {
      type: Sequelize.INTEGER, // 1 = Yes, 2 = No (from legacy)
      allowNull: true,
    });

    await checkAndAddColumn("projects", "blockUrban", {
      type: Sequelize.INTEGER, // 1 = block, 2 = urban (from legacy)
      allowNull: true,
    });

    await checkAndAddColumn("projects", "whetherLandAvailable", {
      type: Sequelize.INTEGER, // 1 = Yes, 2 = No (from legacy)
      allowNull: true,
    });

    await checkAndAddColumn("projects", "refStatusId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await checkAndAddColumn("projects", "refStatusIdState", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await checkAndAddColumn("projects", "refStatusIdAdmin", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    // Add extended per-unit fields to projectUnitDetails table
    await checkAndAddColumn("projectUnitDetails", "autonomousDistrictCouncilsId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "municipalCorporationsId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "townId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "hqId", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsCompleted", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsWorkInProgress", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsNotStarted", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsFunctional", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsCompletedNotFunctional", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsWorkCompletedPercentage", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "noOfUnitsTobedropped", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "stateOfWork", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "expectedDateOfCompletion", {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "proposedUnitCostByState", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "proposedUnitCostByPmu", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "proposedUnitCostBySc", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "proposedUnitCostByMoma", {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "whetherLandAvailable", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "isLandInPossession", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "annualPlan", {
      type: Sequelize.STRING(25),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "projectDuration", {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "proposingDeptName", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "femaleCentricProjects", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "sharingRatio", {
      type: Sequelize.STRING(15),
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "stateRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "stateDeptRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "momaRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "pmuRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "apprisalRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "scRemarks", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "refStatusId", {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await checkAndAddColumn("projectUnitDetails", "submittedBy", {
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


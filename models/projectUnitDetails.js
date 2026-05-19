"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectUnitDetails extends Model {
    static associate(models) {
      projectUnitDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
      projectUnitDetails.belongsTo(models.areaTypes, {
        foreignKey: "areaTypeId",
        as: "areaType",
      });
      projectUnitDetails.belongsTo(models.blocks, {
        foreignKey: "blockId",
        as: "block",
      });
      projectUnitDetails.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
      projectUnitDetails.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
    }
  }

  projectUnitDetails.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },

      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      unitId: DataTypes.STRING,

      // Unit-level location / classification
      areaTypeId: DataTypes.STRING(15),
      blockId: DataTypes.STRING(15),
      districtId: DataTypes.STRING(15),
      stateId: DataTypes.STRING(15),

      // Basic unit info (mirrors some project fields at unit level)
      pincode: DataTypes.INTEGER,
      titleOrProjectName: DataTypes.STRING(500),
      departmentName: DataTypes.STRING,
      address: DataTypes.TEXT,
      lat: DataTypes.DECIMAL(9, 6),
      lng: DataTypes.DECIMAL(9, 6),

      // Cost and duration for the unit
      unitCost: DataTypes.DECIMAL(20, 4),
      projectDurationMonths: DataTypes.INTEGER,

      // Legacy / extended per-unit details
      autonomousDistrictCouncilsId: DataTypes.STRING(15),
      municipalCorporationsId: DataTypes.STRING(15),
      townId: DataTypes.STRING(15),
      hqId: DataTypes.STRING(15),
      noOfUnitsCompleted: DataTypes.INTEGER,
      noOfUnitsWorkInProgress: DataTypes.INTEGER,
      noOfUnitsNotStarted: DataTypes.INTEGER,
      noOfUnitsFunctional: DataTypes.INTEGER,
      noOfUnitsCompletedNotFunctional: DataTypes.INTEGER,
      noOfUnitsWorkCompletedPercentage: DataTypes.INTEGER,
      noOfUnitsTobedropped: DataTypes.INTEGER,
      stateOfWork: DataTypes.INTEGER,
      expectedDateOfCompletion: DataTypes.DATEONLY,
      proposedUnitCostByState: DataTypes.DECIMAL(12, 2),
      proposedUnitCostByPmu: DataTypes.DECIMAL(12, 2),
      proposedUnitCostBySc: DataTypes.DECIMAL(12, 2),
      proposedUnitCostByMoma: DataTypes.DECIMAL(12, 2),
      whetherLandAvailable: DataTypes.INTEGER,
      isLandInPossession: DataTypes.INTEGER,
      annualPlan: DataTypes.STRING(25),
      projectDuration: DataTypes.STRING(50),
      proposingDeptName: DataTypes.STRING,
      femaleCentricProjects: DataTypes.STRING(15),
      sharingRatio: DataTypes.STRING(15),
      stateRemarks: DataTypes.TEXT,
      stateDeptRemarks: DataTypes.TEXT,
      momaRemarks: DataTypes.TEXT,
      pmuRemarks: DataTypes.TEXT,
      apprisalRemarks: DataTypes.TEXT,
      scRemarks: DataTypes.TEXT,
      refStatusId: DataTypes.INTEGER,
      submittedBy: DataTypes.INTEGER,

      // New columns from Dashboard requirements
      number_of_units: DataTypes.INTEGER,
      completed_not_functional_units: DataTypes.INTEGER,
      completed_functional_units: DataTypes.INTEGER,
      unit_dropped: DataTypes.INTEGER,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectUnitDetails",
      tableName: "projectUnitDetails",
    }
  );

  return projectUnitDetails;
};


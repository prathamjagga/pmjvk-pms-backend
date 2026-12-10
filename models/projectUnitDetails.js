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
      projectUnitDetails.belongsTo(models.sharingRatios, {
        foreignKey: "sharingRatio",
        as: "sharingRatioDetails",
      });
      projectUnitDetails.hasMany(models.projectUnitOfficers, {
        foreignKey: "projectUnitId",
        as: "officers",
      });
      projectUnitDetails.hasMany(models.attachments, {
        foreignKey: "entityId",
        as: "attachments",
      });
      projectUnitDetails.hasMany(models.userProjects, {
        foreignKey: "projectId",
        as: "userProjects",
      });
      projectUnitDetails.belongsTo(models.nirdprResponses, {
        foreignKey: "nirdprResponseId",
        as: "nirdprResponse",
      });
      projectUnitDetails.hasMany(models.nirdprUnitAssignments, {
        foreignKey: "projectUnitId",
        as: "nirdprAssignments",
      });
      projectUnitDetails.hasOne(models.dmwoResponses, {
        foreignKey: "unitId",
        as: "dmwoResponse",
      });
      projectUnitDetails.hasOne(models.dmwoAssetVerifications, {
        foreignKey: "unitId",
        as: "dmwoAssetVerification",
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
      isNigrani: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      isGeotagged: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      /** Legacy Nigrani CSV/API Current Status: completed | wip | notStarted | new */
      nigraniCurrentStatus: {
        type: DataTypes.STRING(32),
        allowNull: true,
      },
      isEligibleForGeotagging: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      gatishaktifetch: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      datatime: {
        type: DataTypes.DATE,
        allowNull: true,
      },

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
      proposedUnitCostByState: DataTypes.DECIMAL(20, 2),
      proposedUnitCostByPmu: DataTypes.DECIMAL(20, 2),
      proposedUnitCostBySc: DataTypes.DECIMAL(20, 2),
      proposedUnitCostByMoma: DataTypes.DECIMAL(20, 2),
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

      // Legacy / FMS sync fields
      unitCode: DataTypes.TEXT,
      pmjvkUcLegacyId: DataTypes.INTEGER,
      organization: DataTypes.TEXT,
      msdpSubdistrictId: DataTypes.INTEGER,
      districtCode: DataTypes.TEXT,
      nameOfTheExecutingDepartment: DataTypes.TEXT,
      blockTownName: DataTypes.TEXT,
      refLocationTypeId: DataTypes.INTEGER,
      completeAddress: DataTypes.TEXT,
      completeAddress12092025: DataTypes.TEXT,
      deletedAt: DataTypes.DATE,
      isDeleted: DataTypes.SMALLINT,
      ecMeetingDate: DataTypes.DATEONLY,
      centralRelDate1Old: DataTypes.DATEONLY,
      centralRelDate1: DataTypes.DATEONLY,
      financialYear1: DataTypes.TEXT,
      stateRelDate1: DataTypes.DATEONLY,
      ucPending1: DataTypes.DECIMAL,
      centralRelDate2Old: DataTypes.DATEONLY,
      centralRelDate2: DataTypes.DATEONLY,
      financialYear2: DataTypes.TEXT,
      stateRelDate2: DataTypes.DATEONLY,
      ucPending2: DataTypes.DECIMAL,
      centralRelDate3Old: DataTypes.DATEONLY,
      centralRelDate3: DataTypes.DATEONLY,
      financialYear3: DataTypes.TEXT,
      stateRelDate3: DataTypes.DATEONLY,
      ucPending3: DataTypes.DECIMAL,
      centralShare: DataTypes.DECIMAL,
      stateShare: DataTypes.DECIMAL,
      topupShare: {
        type: DataTypes.DOUBLE,
        defaultValue: 0,
      },
      centralRel1: DataTypes.DECIMAL,
      stateRel1: DataTypes.DECIMAL,
      expCentralShare1: DataTypes.DECIMAL,
      stateAmountRefund1: DataTypes.DECIMAL,
      centralRel2: DataTypes.DECIMAL,
      stateRel2: DataTypes.DECIMAL,
      expCentralShare2: DataTypes.DECIMAL,
      stateAmountRefund2: DataTypes.DECIMAL,
      centralRel3: DataTypes.DECIMAL,
      stateRel3: DataTypes.DECIMAL,
      expCentralShare3: DataTypes.DECIMAL,
      expTotal: DataTypes.DECIMAL,
      expStateTotal: DataTypes.DECIMAL,
      udiseCode: DataTypes.TEXT,
      stateReleaseTotal: DataTypes.DECIMAL,
      stateAmountRefund3: DataTypes.DECIMAL,
      droppedUnit: DataTypes.INTEGER,
      typeString: DataTypes.TEXT,
      stateRelDate2New: DataTypes.DATEONLY,
      stateRelDate3New: DataTypes.DATEONLY,
      likelyNoBeneficiariesProposedFacility: DataTypes.TEXT,
      likelyNoEmploymentGeneratedFromProposed: DataTypes.TEXT,
      beneficiaryDetail: DataTypes.TEXT,
      submittedQuestionnaire: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {},
      },
      isNirdprMonitored: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      nirdprResponseId: DataTypes.STRING(15),

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectUnitDetails",
      tableName: "projectUnitDetails",
      indexes: [
        { name: "project_unit_details_project_id", fields: ["projectId"] },
        { name: "project_unit_details_block_id", fields: ["blockId"] },
        { name: "project_unit_details_state_id", fields: ["stateId"] },
        { name: "project_unit_details_district_id", fields: ["districtId"] },
      ],
    }
  );

  return projectUnitDetails;
};

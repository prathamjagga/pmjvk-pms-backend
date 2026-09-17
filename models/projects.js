"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");
module.exports = (sequelize, DataTypes) => {
  class projects extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projects.hasMany(models.projectMilestones, {
        foreignKey: "projectId",
        as: "projectMilestones",
      });
      projects.hasOne(models.projectLandDetails, {
        foreignKey: "projectId",
        as: "landDetails",
      });
      projects.hasOne(models.projectContactDetails, {
        foreignKey: "projectId",
        as: "contactDetails",
      });
      projects.hasOne(models.projectTenderDetails, {
        foreignKey: "projectId",
        as: "tenderDetails",
      });
      projects.hasOne(models.attachments, {
        foreignKey: "entityId",
        as: "attachment",
      });
      projects.hasOne(models.projectFinancialDetails, {
        foreignKey: "projectId",
        as: "financialDetails",
      });
      projects.belongsTo(models.refStatuses, {
        foreignKey: "refStatusId",
        as: "refStatus",
      });
      projects.hasMany(models.projectFundingPartners, {
        foreignKey: "projectId",
        as: "fundingPartners",
      });
      projects.belongsTo(models.contractors, {
        foreignKey: "contractorId",
        as: "contractor",
      });
      projects.hasMany(models.userProjects, {
        foreignKey: "projectId",
      });
      projects.hasMany(models.projectUnitDetails, {
        foreignKey: "projectId",
        as: "unitDetails",
      });
      projects.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
      projects.belongsTo(models.blocks, {
        foreignKey: "blockId",
        as: "block",
      });
      projects.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      projects.belongsTo(models.projectBatches, {
        foreignKey: "batchId",
        as: "batch",
      });
      projects.hasMany(models.projectApprovalLogs, {
        foreignKey: "projectId",
        as: "approvalLogs",
      });
      projects.belongsTo(models.sectors, {
        foreignKey: "sectorId",
        as: "sector",
      });
      projects.belongsTo(models.projectTypes, {
        foreignKey: "projectTypeId",
        as: "projectType",
      });
      projects.belongsTo(models.projectSchemes, {
        foreignKey: "projectSchemeId",
        as: "projectScheme",
      });
      projects.belongsTo(models.sharingRatios, {
        foreignKey: "sharingRatioId",
        as: "sharingRatio",
      });
      projects.belongsTo(models.pqProjectTypes, {
        foreignKey: "pqProjectTypeId",
        as: "pqProjectType",
      });
      projects.belongsTo(models.projectSubTypes, {
        foreignKey: "projectSubTypeId",
        as: "projectSubType",
      });
      projects.belongsTo(models.financialYears, {
        foreignKey: "projectTenureFromFYID",
        as: "projectTenureFrom",
      });
      projects.belongsTo(models.financialYears, {
        foreignKey: "projectTenureTillFY",
        as: "projectTenureTillFinancialYear",
      });
      projects.belongsTo(models.financialYears, {
        foreignKey: "yearApproval",
        as: "approvalFinancialYear",
      });
      projects.belongsTo(models.cgos, {
        foreignKey: "cgoId",
        as: "cgo",
      });
      projects.hasMany(models.projectMajorInitiativeTypes, {
        foreignKey: "projectId",
        as: "projectMajorInitiativeTypes",
      });
    }
  }
  projects.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => {
          const randomId = utils.genrateUUI();
          return randomId;
        },
        primaryKey: true,
      },
      projectUniqueId: {
        type: DataTypes.TEXT,
        allowNull: true,
        unique: true,
      },
      // Foreign keys (UUID strings, length 15)
      districtId: DataTypes.STRING(15),
      blockId: DataTypes.STRING(15),
      stateId: DataTypes.STRING(15),
      sectorId: DataTypes.STRING(15),
      projectTypeId: DataTypes.STRING(15),
      projectSchemeId: DataTypes.STRING(15),
      sharingRatioId: DataTypes.STRING(15),
      projectTenureFromFYID: DataTypes.STRING(15),
      projectTenureTillFY: DataTypes.STRING(15),
      pqProjectTypeId: DataTypes.STRING(15),
      projectSubTypeId: DataTypes.STRING(15),
      contractorId: DataTypes.STRING(15),
      cgoId: DataTypes.STRING(15),

      // Core project details
      status: DataTypes.STRING(25),
      infrastructureType: DataTypes.STRING(25),
      projectClassification: DataTypes.STRING,
      howManyLocations: DataTypes.STRING,
      projectName: DataTypes.TEXT,

      // Location
      lat: DataTypes.TEXT,
      lng: DataTypes.TEXT,
      stateName: DataTypes.TEXT,
      districtName: DataTypes.TEXT,
      blockTownName: DataTypes.TEXT,
      address: DataTypes.TEXT,
      pincode: DataTypes.INTEGER,

      // Units and costs
      unitCount: DataTypes.DECIMAL(11, 3),
      nUnits: DataTypes.DECIMAL(20, 4),
      unit_cost: DataTypes.DOUBLE,

      // Dates and duration
      projectStartDate: DataTypes.DATEONLY,
      projectEndDate: DataTypes.DATEONLY,
      expectedCompletionDate: DataTypes.DATEONLY,

      // Booleans / flags
      hasActiveTenders: DataTypes.BOOLEAN,
      hasActivePostSnaUc: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      hasActiveUcReconciliation: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      hasActiveTenderReconciliation: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      hasActiveQprDrops: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      hasActiveSparshBills: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      isPmjvk: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      isProposal: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },

      year: DataTypes.STRING(4),
      yearApproval: DataTypes.STRING(15),
      visitCount: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },

      // Misc details
      proposingDeptName: DataTypes.STRING,
      projectDescription: DataTypes.TEXT,
      beneficiaryDetail: DataTypes.TEXT,
      likelyNumberOfBeneficaries: DataTypes.DECIMAL(20, 4),
      likelyNumberOfEmployeementGenerated: DataTypes.DECIMAL(20, 4),

      // Legacy mapping / extra metadata
      msdpItemsId: DataTypes.INTEGER,
      refSubItemsId: DataTypes.INTEGER,
      whetherNewProject: DataTypes.INTEGER,
      blockUrban: DataTypes.INTEGER,
      whetherLandAvailable: DataTypes.INTEGER,
      refStatusId: DataTypes.STRING(15),
      refStatusIdState: DataTypes.STRING(15),
      refStatusIdAdmin: DataTypes.STRING(15),

      // JSON data
      monthlyProgressJson: DataTypes.JSON,
      otherInfoJson: DataTypes.JSON,

      // New columns from Dashboard requirements
      ec_number: DataTypes.STRING,
      ec_meeting_date: DataTypes.DATEONLY,
      numberOfUnits: DataTypes.INTEGER,
      completedNotFunctionalUnits: DataTypes.INTEGER,
      completedFunctionalUnits: DataTypes.INTEGER,
      unitDropped: DataTypes.INTEGER,

      // Legacy / FMS sync fields
      tempId: DataTypes.TEXT,
      unitNo: DataTypes.TEXT,
      projectRefNo: DataTypes.INTEGER,
      asDate: DataTypes.DATEONLY,
      ecNumber: DataTypes.TEXT,
      scNumber: DataTypes.TEXT,
      fileComputerNumber: DataTypes.TEXT,
      ecMeetingFirstDate: DataTypes.DATEONLY,
      ecMeetingFirstDateTest: DataTypes.DATEONLY,
      ecMeetingSecondDate: DataTypes.DATEONLY,
      sameAllUnits: DataTypes.SMALLINT,
      msdpItemsName: DataTypes.TEXT,
      refSubItemsName: DataTypes.TEXT,
      msdpSectorName: DataTypes.TEXT,
      whetherGirlsCentric: DataTypes.TEXT,
      droppedUnitsNumber: DataTypes.INTEGER,
      unitSanctioned: DataTypes.INTEGER,
      unitsCompleted: DataTypes.INTEGER,
      workInProgressUnits: DataTypes.INTEGER,
      unitsNotStarted: DataTypes.INTEGER,
      unitsFunctional: DataTypes.INTEGER,
      remarks: DataTypes.TEXT,
      checkerRemarks: DataTypes.TEXT,
      approverRemarks: DataTypes.TEXT,
      returnRemarks: DataTypes.TEXT,
      ministryRecommendation: DataTypes.TEXT,
      approvalDate: DataTypes.DATE,
      refStatusIdProject: DataTypes.STRING(15),
      priority: DataTypes.TEXT,
      stateRemarks: DataTypes.TEXT,
      stateDeptRemarks: DataTypes.TEXT,
      momaRemarks: DataTypes.TEXT,
      pmuRemarks: DataTypes.TEXT,
      lineMinistryRemarks: DataTypes.TEXT,
      scRemarks: DataTypes.TEXT,
      technicalRemarks: DataTypes.TEXT,
      quarter1Status: DataTypes.TEXT,
      quarter2Status: DataTypes.TEXT,
      quarter3Status: DataTypes.TEXT,
      quarter4Status: DataTypes.TEXT,
      deletedAt: DataTypes.DATE,
      isDeleted: DataTypes.SMALLINT,
      submittedByProject: DataTypes.INTEGER,
      principalType: DataTypes.INTEGER,
      principalDate: DataTypes.DATEONLY,
      principalRemarks: DataTypes.TEXT,
      majorInitiativeType: DataTypes.TEXT,
      majorInitiativeDate: DataTypes.DATE,
      majorInitiativeRemarks2: DataTypes.TEXT,
      typeString: DataTypes.TEXT,
      projectTypeString: DataTypes.TEXT,
      annualVersion: DataTypes.INTEGER,
      finalSubmit: DataTypes.INTEGER,
      finalSubmitDate: DataTypes.DATE,
      legacyId: DataTypes.INTEGER,

      // Audit
      createdBy: DataTypes.TEXT,
      updatedBy: DataTypes.TEXT,
      createdByRole: DataTypes.STRING(15),
      createdByDistrict: DataTypes.STRING(15),
      createdByState: DataTypes.STRING(15),

      approvalPipeline: DataTypes.JSON,
      currentLevelIndex: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: 0,
      },
      currentLevelStatus: {
        type: DataTypes.STRING(50),
        allowNull: true,
        defaultValue: "Draft",
      },
      priorityString: DataTypes.STRING(30),
      batchId: DataTypes.STRING(15),
      lastRemark: DataTypes.TEXT,
      financialPlanningEnabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      sequelize,
      modelName: "projects",
      tableName: "projects",
      indexes: [
        { name: "projects_district_id", fields: ["districtId"] },
        { name: "projects_state_id", fields: ["stateId"] },
        { name: "projects_scheme_id", fields: ["projectSchemeId"] },
        { name: "projects_ref_status_id", fields: ["refStatusId"] },
        { name: "projects_status", fields: ["status"] },
        { name: "projects_created_at", fields: ["createdAt"] },
      ],
    }
  );
  return projects;
};

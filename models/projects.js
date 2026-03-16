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
      projects.hasOne(models.projectFinancialDetails, {
        foreignKey: "projectId",
        as: "financialDetails",
      });
      projects.hasMany(models.projectFundingPartners, {
        foreignKey: "projectId",
        as: "fundingPartners",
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
        type: DataTypes.STRING(30),
        allowNull: true,
        unique: true,
      },
      // Foreign keys (UUID strings, length 15)
      districtId: DataTypes.STRING(15),
      sectorId: DataTypes.STRING(15),
      projectTypeId: DataTypes.STRING(15),
      projectSchemeId: DataTypes.STRING(15),
      sharingRatioId: DataTypes.STRING(15),
      projectTenureFromFYID: DataTypes.STRING(15),
      projectTenureTillFY: DataTypes.STRING(15),
      pqProjectTypeId: DataTypes.STRING(15),
      projectSubTypeId: DataTypes.STRING(15),

      // Core project details
      status: DataTypes.STRING(25),
      projectClassification: DataTypes.STRING,
      howManyLocations: DataTypes.STRING,
      projectName: DataTypes.STRING(255),

      // Location
      lat: DataTypes.DECIMAL(9, 6),
      lng: DataTypes.DECIMAL(9, 6),
      address: DataTypes.TEXT,
      pincode: DataTypes.INTEGER,

      // Units and costs
      unitCount: DataTypes.INTEGER,
      nUnits: DataTypes.FLOAT,
      unit_cost: DataTypes.FLOAT,

      // Dates and duration
      projectStartDate: DataTypes.DATE,
      expectedCompletionDate: DataTypes.DATE,

      // Financial / economic indicators
      otherCostDescription: DataTypes.TEXT,
      otherCostTargetValue: DataTypes.FLOAT,
      otherCostActualExpenditure: DataTypes.FLOAT,

      // Booleans / flags
      hasActiveTenders: DataTypes.BOOLEAN,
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
      likelyNumberOfBeneficaries: DataTypes.FLOAT,
      likelyNumberOfEmployeementGenerated: DataTypes.FLOAT,

      // Legacy mapping / extra metadata
      msdpItemsId: DataTypes.INTEGER,
      refSubItemsId: DataTypes.INTEGER,
      whetherNewProject: DataTypes.INTEGER,
      blockUrban: DataTypes.INTEGER,
      whetherLandAvailable: DataTypes.INTEGER,
      refStatusId: DataTypes.INTEGER,
      refStatusIdState: DataTypes.INTEGER,
      refStatusIdAdmin: DataTypes.INTEGER,

      // JSON data
      monthlyProgressJson: DataTypes.JSON,

      // New columns from Dashboard requirements
      ec_number: DataTypes.STRING,
      ec_meeting_date: DataTypes.DATE,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projects",
      tableName: "projects",
    }
  );
  return projects;
};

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
      // Associations are defined centrally in models/index.js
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
      projectUniqueId: DataTypes.STRING(12),
      // Foreign keys (UUID strings, length 15)
      districtId: DataTypes.STRING(15),
      sectorId: DataTypes.STRING(15),
      projectTypeId: DataTypes.STRING(15),
      subSectorId: DataTypes.STRING(15),
      projectSchemeId: DataTypes.STRING(15),
      areaTypeId: DataTypes.STRING(15),
      blockId: DataTypes.STRING(15),
      projectTenureFromFYID: DataTypes.STRING(15),
      projectTenureTillFY: DataTypes.STRING(15),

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
      unitCostLacs: DataTypes.FLOAT,

      // Dates and duration
      projectStartDate: DataTypes.DATE,
      expectedCompletionDate: DataTypes.DATE,
      projectDurationMonths: DataTypes.INTEGER,

      // Financial / economic indicators

      // Booleans / flags
      hasActiveTenders: DataTypes.BOOLEAN,
      isProposal: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },

      // Misc details
      proposingDeptName: DataTypes.STRING,
      projectDescription: DataTypes.TEXT,
      beneficiaryDetail: DataTypes.TEXT,
      likelyNumberOfBeneficaries: DataTypes.FLOAT,
      likelyNumberOfEmployeementGenerated: DataTypes.FLOAT,

      // JSON data
      monthlyProgressJson: DataTypes.JSON,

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

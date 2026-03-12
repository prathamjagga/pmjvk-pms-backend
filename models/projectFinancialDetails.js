"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectFinancialDetails extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectFinancialDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
      projectFinancialDetails.belongsTo(models.financialYears, {
        foreignKey: "baseFinancialYearId",
        as: "baseFinancialYear",
      });
    }
  }

  projectFinancialDetails.init(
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
        unique: true,
      },

      totalProjectCost: DataTypes.FLOAT,
      baseFinancialYearId: DataTypes.STRING(15),
      isProjCostInclLandCost: DataTypes.BOOLEAN,
      landCostValue: DataTypes.FLOAT,
      isOtherProjPartOfProjCost: DataTypes.BOOLEAN,
      asOnDate: DataTypes.DATE,
      totalCapOutlay: DataTypes.FLOAT,
      projCostIncrd: DataTypes.FLOAT,
      totalActExpAsOnDate: DataTypes.FLOAT,
      projCostBeyond: DataTypes.FLOAT,
      centralSupport: DataTypes.FLOAT,
      stateSupport: DataTypes.FLOAT,
      isExtAidedProj: DataTypes.BOOLEAN,
      debtSupport: DataTypes.FLOAT,
      internalAccurals: DataTypes.FLOAT,
      externalAid: DataTypes.FLOAT,
      hasOtherSourcesFunding: DataTypes.BOOLEAN,

      // New columns from Dashboard requirements
      total_central_release: DataTypes.FLOAT,
      total_state_release: DataTypes.FLOAT,
      totalCentralUcReceived: DataTypes.FLOAT,
      totalStateUcReceived: DataTypes.FLOAT,
      total_central_expenditure: DataTypes.FLOAT,
      total_billed_amount_rupees: DataTypes.FLOAT,
      total_billed_amount: DataTypes.FLOAT,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectFinancialDetails",
      tableName: "projectFinancialDetails",
    }
  );

  return projectFinancialDetails;
};

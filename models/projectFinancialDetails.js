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

      totalProjectCost: DataTypes.DOUBLE,
      baseFinancialYearId: DataTypes.STRING(15),
      isProjCostInclLandCost: DataTypes.BOOLEAN,
      landCostValue: DataTypes.DECIMAL(20, 4),
      isOtherProjPartOfProjCost: DataTypes.BOOLEAN,
      asOnDate: DataTypes.DATEONLY,
      totalCapOutlay: DataTypes.DECIMAL(20, 4),
      projCostIncrd: DataTypes.DECIMAL(20, 4),
      totalActExpAsOnDate: DataTypes.DECIMAL(20, 4),
      projCostBeyond: DataTypes.DECIMAL(20, 4),
      centralSupport: DataTypes.DOUBLE,
      stateSupport: DataTypes.DOUBLE,
      topupShare: {
        type: DataTypes.DOUBLE,
        defaultValue: 0,
      },
      // SPARSH top-up booked on bill close, in rupees, same as
      // total_billed_amount and central_share_bill. PATCH /billed-amount adds
      // topupShareRupees with no conversion. Tender reconciliation does not
      // write this column.
      topupBill: {
        type: DataTypes.DOUBLE,
        defaultValue: 0,
      },
      isExtAidedProj: DataTypes.BOOLEAN,
      debtSupport: DataTypes.DECIMAL(20, 4),
      internalAccurals: DataTypes.DECIMAL(20, 4),
      externalAid: DataTypes.DECIMAL(20, 4),
      hasOtherSourcesFunding: DataTypes.BOOLEAN,

      // Other cost fields
      otherCostDescription: DataTypes.TEXT,
      otherCostTargetValue: DataTypes.DECIMAL(20, 4),
      otherCostActualExpenditure: DataTypes.DECIMAL(20, 4),

      // New columns from Dashboard requirements
      total_central_release: DataTypes.FLOAT,
      total_state_release: DataTypes.FLOAT,
      totalCentralUcReceived: DataTypes.FLOAT,
      totalStateUcReceived: DataTypes.FLOAT,
      total_central_expenditure: DataTypes.FLOAT,
      total_billed_amount_rupees: DataTypes.FLOAT,
      total_billed_amount: DataTypes.FLOAT,
      // SPARSH bill amounts currently reserved/held against this project —
      // netAmount is held when a bill is linked to the project, released on
      // reject, or converted into total_billed_amount on PAO's final approval.
      held_amount_rupees: DataTypes.FLOAT,
      held_amount: DataTypes.FLOAT,
      // Central-only slice of held_amount/held_amount_rupees (which are the
      // bill's full gross central+state amount) — eligibility checks against
      // centralSupport (central-only) must use this, not the gross figure,
      // or the state's share gets counted against the central ceiling too.
      held_amount_central_rupees: DataTypes.FLOAT,
      held_amount_central: DataTypes.FLOAT,
      central_share_bill: DataTypes.NUMERIC,
      state_share_bill: DataTypes.NUMERIC,
      centralShareApproved: DataTypes.DECIMAL(20, 4),
      totalCostApproved: DataTypes.DECIMAL(20, 4),
      maxEligibleAmt: DataTypes.DECIMAL(20, 4),
      totalCost: DataTypes.DECIMAL(20, 4),
      financialPlanning: DataTypes.JSON,
      total_uc_pending: DataTypes.NUMERIC,
      legacyId: DataTypes.INTEGER,

      // PFMS payment file — budget allocation head code per project
      // Example: "4225041022719530531VN"  Set by admin; used by FMS batch payment file generator.
      stateBudgetHead: DataTypes.STRING(100),

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectFinancialDetails",
      tableName: "projectFinancialDetails",
      indexes: [
        { name: "project_financial_details_project_id", fields: ["projectId"] },
      ],
    }
  );

  return projectFinancialDetails;
};

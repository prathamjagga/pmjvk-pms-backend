"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class vouchers extends Model {
    static associate(models) {
      vouchers.hasMany(models.voucherApprovals, {
        foreignKey: "voucherId",
        as: "approvals",
      });
      vouchers.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
      vouchers.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      vouchers.hasMany(models.attachments, {
        foreignKey: "entityId",
        constraints: false,
        scope: {
          entityType: "VOUCHER",
        },
        as: "attachments",
      });
      vouchers.belongsTo(models.contractors, {
        foreignKey: "contractorId",
        as: "contractor",
      });
      vouchers.hasMany(models.voucherDeductions, {
        foreignKey: "voucherId",
        as: "deductions",
      });
      vouchers.hasMany(models.voucherQueryLogs, {
        foreignKey: "voucherId",
        as: "queryLogs",
      });
    }
  }

  vouchers.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      voucherNumber: { type: DataTypes.STRING(15), allowNull: false, unique: true },
      projectId: { type: DataTypes.STRING(15), allowNull: false },
      milestoneId: { type: DataTypes.STRING(15), allowNull: true },
      expenseType: { type: DataTypes.STRING(100), allowNull: false },
      amount: { type: DataTypes.DECIMAL(20, 4), allowNull: false },
      status: { type: DataTypes.STRING(25), defaultValue: "Draft" },
      currentStage: { type: DataTypes.STRING(25), defaultValue: "Draft" }, // Draft, L1, L2, L3, Query Raised, Completed
      description: { type: DataTypes.TEXT, allowNull: true },
      voucherDate: { type: DataTypes.DATEONLY, allowNull: true },
      pfmsBillSubmnDate: { type: DataTypes.DATEONLY, allowNull: true },
      createdBy: { type: DataTypes.STRING(15), allowNull: true },
      updatedBy: { type: DataTypes.STRING(15), allowNull: true },
      pfmsId: { type: DataTypes.STRING, allowNull: true },
      billNumber: { type: DataTypes.STRING(100), allowNull: true },
      invoiceDate: { type: DataTypes.DATEONLY, allowNull: true },
      netPayment: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: true,
        comment: "Gross amount minus total deductions",
      },
      contractorId: { type: DataTypes.STRING(15), allowNull: true },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true, allowNull: false },
    },
    {
      sequelize,
      modelName: "vouchers",
      tableName: "vouchers",
      defaultScope: {
        where: {
          isActive: true,
        },
      },
      scopes: {
        withInactive: { where: {} },
      },
    }
  );

  return vouchers;
};

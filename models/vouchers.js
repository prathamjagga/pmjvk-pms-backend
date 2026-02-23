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
      voucherNumber: { type: DataTypes.STRING(50), allowNull: false, unique: true },
      projectId: { type: DataTypes.STRING(15), allowNull: false },
      expenseType: { type: DataTypes.STRING(100), allowNull: false },
      amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
      status: { type: DataTypes.STRING(25), defaultValue: "Pending" },
      currentStage: { type: DataTypes.STRING(25), defaultValue: "L1" }, // L1, L2, L3, Completed
      description: { type: DataTypes.TEXT, allowNull: true },
      voucherDate: { type: DataTypes.DATEONLY, allowNull: true },
      attachmentUrl: { type: DataTypes.STRING, allowNull: true },
      createdBy: { type: DataTypes.STRING(15), allowNull: true },
      updatedBy: { type: DataTypes.STRING(15), allowNull: true },
    },
    {
      sequelize,
      modelName: "vouchers",
      tableName: "vouchers",
    }
  );

  return vouchers;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class contractors extends Model {
    static associate(models) {
      contractors.hasMany(models.vouchers, {
        foreignKey: "contractorId",
        as: "vouchers",
      });
      contractors.hasMany(models.projects, {
        foreignKey: "contractorId",
        as: "projects",
      });
    }
  }

  contractors.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      contractorName: { type: DataTypes.STRING(200), allowNull: false },
      contractorType: { type: DataTypes.STRING(100), allowNull: true },
      contractorCategory: { type: DataTypes.STRING(100), allowNull: true },
      mobile: { type: DataTypes.STRING(20), allowNull: true },
      email: { type: DataTypes.STRING(100), allowNull: true },
      address: { type: DataTypes.TEXT, allowNull: true },
      panNumber: { type: DataTypes.STRING(10), allowNull: true },
      gstNumber: { type: DataTypes.STRING(50), allowNull: true },
      tinNumber: { type: DataTypes.STRING(50), allowNull: true },
      accountNumber: { type: DataTypes.STRING(50), allowNull: false },
      accountHolderName: { type: DataTypes.STRING(200), allowNull: true },
      ifscCode: { type: DataTypes.STRING(20), allowNull: false },
      bankName: { type: DataTypes.STRING(200), allowNull: true },
      status: { type: DataTypes.STRING(20), defaultValue: "Active", allowNull: false },
      createdBy: { type: DataTypes.STRING(15), allowNull: true },
      updatedBy: { type: DataTypes.STRING(15), allowNull: true },
      approvedBy: { type: DataTypes.STRING(15), allowNull: true },
      approvedAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: "contractors",
      tableName: "contractors",
      defaultScope: {
        where: { status: "Active" },
      },
      scopes: {
        all: { where: {} },
      },
    }
  );

  return contractors;
};

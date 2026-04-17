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
      name: { type: DataTypes.STRING(200), allowNull: false },
      accountNumber: { type: DataTypes.STRING(50), allowNull: false },
      ifscCode: { type: DataTypes.STRING(20), allowNull: false },
      bankName: { type: DataTypes.STRING(200), allowNull: true },
      branchName: { type: DataTypes.STRING(200), allowNull: true },
      panNumber: { type: DataTypes.STRING(10), allowNull: true },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true, allowNull: false },
    },
    {
      sequelize,
      modelName: "contractors",
      tableName: "contractors",
      defaultScope: {
        where: { isActive: true },
      },
      scopes: {
        withInactive: { where: {} },
      },
    }
  );

  return contractors;
};

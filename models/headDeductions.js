"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class headDeductions extends Model {
    static associate(models) {
      headDeductions.hasMany(models.voucherDeductions, {
        foreignKey: "headDeductionId",
        as: "voucherDeductions",
      });
    }
  }

  headDeductions.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      name: { type: DataTypes.STRING(200), allowNull: false },
      category: {
        type: DataTypes.STRING(100),
        allowNull: true,
        comment: "Statutory, Contractual, PMJVK Rule, Technical, Financial etc.",
      },
      type: {
        type: DataTypes.ENUM("PERCENTAGE", "FIXED"),
        allowNull: false,
        defaultValue: "PERCENTAGE",
        comment: "PERCENTAGE = auto-calculated from gross amount; FIXED = user enters amount manually",
      },
      rate: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        comment: "Default rate for PERCENTAGE type (e.g. 2.00 means 2%). Null for FIXED type.",
      },
      isActive: { type: DataTypes.BOOLEAN, defaultValue: true, allowNull: false },
    },
    {
      sequelize,
      modelName: "headDeductions",
      tableName: "headDeductions",
      defaultScope: {
        where: { isActive: true },
      },
      scopes: {
        withInactive: { where: {} },
      },
    }
  );

  return headDeductions;
};

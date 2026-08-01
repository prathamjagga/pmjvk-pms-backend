"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class interestDepositToCfi extends Model {
    static associate(models) {
      interestDepositToCfi.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      interestDepositToCfi.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      interestDepositToCfi.belongsTo(models.users, {
        foreignKey: "updatedBy",
        as: "updater",
      });
      interestDepositToCfi.belongsTo(models.financialYears, {
        foreignKey: "financialYear",
        as: "financialYearDetails",
      });
    }
  }

  interestDepositToCfi.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      amount: DataTypes.DECIMAL(20, 4),
      date: DataTypes.DATEONLY,
      financialYear: DataTypes.STRING(15),
      challanNo: DataTypes.STRING(255),
      remarks: DataTypes.TEXT,
      stateId: DataTypes.STRING(15),
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "interestDepositToCfi",
      tableName: "interestDepositToCfi",
      timestamps: true,
    }
  );

  return interestDepositToCfi;
};

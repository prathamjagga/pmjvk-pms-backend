"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class cfiReturns extends Model {
    static associate(models) {
      cfiReturns.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      cfiReturns.belongsTo(models.cgos, {
        foreignKey: "cgoId",
        as: "cgo",
      });
      cfiReturns.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      cfiReturns.belongsTo(models.users, {
        foreignKey: "updatedBy",
        as: "updater",
      });
      cfiReturns.belongsTo(models.financialYears, {
        foreignKey: "financialYear",
        as: "financialYearDetails",
      });
    }
  }

  cfiReturns.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      amount: DataTypes.DECIMAL(20, 4),
      returnDate: DataTypes.DATEONLY,
      stateId: DataTypes.STRING(15),
      cgoId: DataTypes.STRING(15),
      sanctionNo: DataTypes.STRING(255),
      remarks: DataTypes.TEXT,
      financialYear: DataTypes.STRING(15),
      msdp_fund_allocation_id: DataTypes.INTEGER,
      sanction_document: DataTypes.TEXT,
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
      legacyId: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "cfiReturns",
      tableName: "cfiReturns",
      timestamps: true,
    }
  );

  return cfiReturns;
};

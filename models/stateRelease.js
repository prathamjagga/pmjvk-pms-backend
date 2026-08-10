"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class stateRelease extends Model {
    static associate(models) {
      stateRelease.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      stateRelease.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      stateRelease.belongsTo(models.users, {
        foreignKey: "updatedBy",
        as: "updater",
      });
      stateRelease.belongsTo(models.financialYears, {
        foreignKey: "financialYear",
        as: "financialYearDetails",
      });
    }
  }

  stateRelease.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      financialYear: DataTypes.STRING(15),
      amount: DataTypes.DECIMAL(20, 4),
      releaseDate: DataTypes.DATEONLY,
      releaseNo: DataTypes.STRING(255),
      sanctionNo: DataTypes.STRING(25),
      remarks: DataTypes.TEXT,
      stateId: DataTypes.STRING(15),
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "stateRelease",
      tableName: "stateRelease",
      timestamps: true,
    }
  );

  return stateRelease;
};

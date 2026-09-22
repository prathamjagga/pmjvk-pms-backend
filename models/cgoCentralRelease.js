"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class cgoCentralRelease extends Model {
    static associate(models) {
      cgoCentralRelease.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      cgoCentralRelease.belongsTo(models.cgos, {
        foreignKey: "cgoId",
        as: "cgo",
      });
      cgoCentralRelease.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      cgoCentralRelease.belongsTo(models.users, {
        foreignKey: "updatedBy",
        as: "updater",
      });
      cgoCentralRelease.belongsTo(models.financialYears, {
        foreignKey: "financialYear",
        as: "financialYearDetails",
      });
    }
  }

  cgoCentralRelease.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      amount: DataTypes.DECIMAL(20, 4),
      releaseDate: DataTypes.DATEONLY,
      stateId: DataTypes.STRING(15),
      cgoId: DataTypes.STRING(15),
      cgoType: DataTypes.STRING(500),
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
      modelName: "cgoCentralRelease",
      tableName: "cgoCentralRelease",
      timestamps: true,
    }
  );

  return cgoCentralRelease;
};

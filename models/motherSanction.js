"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class motherSanction extends Model {
    static associate(models) {
      motherSanction.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      motherSanction.belongsTo(models.financialYears, {
        foreignKey: "financialYear",
        as: "financialYearDetails",
      });
    }
  }

  motherSanction.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      sanctionNumber: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      financialYear: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      releaseDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      amountAllocated: {
        type: DataTypes.DOUBLE,
        allowNull: true,
      },
      amountRemaining: {
        type: DataTypes.DOUBLE,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "motherSanction",
      tableName: "motherSanction",
      timestamps: true,
    }
  );

  return motherSanction;
};

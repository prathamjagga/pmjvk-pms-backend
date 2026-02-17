"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class financialYears extends Model {
    static associate(models) {
      // associations if needed
    }
  }

  financialYears.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },

      value: {
        type: DataTypes.STRING(9),   // "2024-25"
        allowNull: false,
        unique: true,
      },

      startYear: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },

      endYear: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },

      isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },

      sortOrder: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "financialYears",
      tableName: "financialYears",
      timestamps: true,
    }
  );

  return financialYears;
};

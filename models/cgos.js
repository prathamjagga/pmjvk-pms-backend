"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class cgos extends Model {
    static associate(models) {
      cgos.hasMany(models.projects, {
        foreignKey: "cgoId",
        as: "projects",
      });
      cgos.hasMany(models.users, {
        foreignKey: "cgoId",
        as: "users",
      });
      cgos.hasMany(models.cfiReturns, {
        foreignKey: "cgoId",
        as: "cfiReturns",
      });
      cgos.hasMany(models.cgoCentralRelease, {
        foreignKey: "cgoId",
        as: "cgoCentralReleases",
      });
      cgos.hasMany(models.interestRemit, {
        foreignKey: "cgoId",
        as: "interestRemits",
      });
    }
  }

  cgos.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      name: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
      },
    },
    {
      sequelize,
      modelName: "cgos",
      tableName: "cgos",
      timestamps: true,
    }
  );

  return cgos;
};

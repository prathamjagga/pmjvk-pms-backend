"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class sectors extends Model {
    static associate(models) {
      sectors.hasMany(models.pqProjectTypes, {
        foreignKey: "sectorId",
        as: "pqProjectTypes"
      });
    }
  }

  sectors.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },

      name: {
        type: DataTypes.STRING(300),
        allowNull: false,
        unique: true,
      },
      label: {
        type: DataTypes.STRING(300),
        allowNull: false,
      },
      order: {
        type: DataTypes.INTEGER,
        field: "order",
      },
      sectorCode: DataTypes.TEXT,
      status: DataTypes.TEXT,
      isDeleted: DataTypes.BOOLEAN,
      legacyId: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "sectors",
      tableName: "sectors",
    }
  );

  return sectors;
};

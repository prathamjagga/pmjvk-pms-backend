"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class latestUpdates extends Model {
    static associate(models) {
      // No associations currently
    }
  }

  latestUpdates.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      heading: {
        type: DataTypes.STRING(500),
        allowNull: false,
      },
      url: {
        type: DataTypes.STRING(2048),
        allowNull: true,
      },
      date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      createdBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      updatedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "latestUpdates",
      tableName: "latestUpdates",
    }
  );

  return latestUpdates;
};


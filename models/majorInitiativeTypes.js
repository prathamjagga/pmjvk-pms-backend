"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class majorInitiativeTypes extends Model {
    static associate(models) {
      majorInitiativeTypes.hasMany(models.projectMajorInitiativeTypes, {
        foreignKey: "majorInitiativeTypeId",
        as: "projectMajorInitiativeTypes",
      });
    }
  }

  majorInitiativeTypes.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "majorInitiativeTypes",
      tableName: "majorInitiativeTypes",
      timestamps: false,
    }
  );

  return majorInitiativeTypes;
};

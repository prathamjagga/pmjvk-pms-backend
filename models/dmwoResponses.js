"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class dmwoResponses extends Model {
    static associate(models) {
      dmwoResponses.belongsTo(models.projectUnitDetails, {
        foreignKey: "unitId",
        as: "unit",
      });
    }
  }

  dmwoResponses.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        primaryKey: true,
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
      },
      unitId: {
        type: DataTypes.STRING(15),
        allowNull: false,
        unique: true,
      },
      tool1Submitted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tool2Submitted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      sequelize,
      modelName: "dmwoResponses",
      tableName: "dmwoResponses",
      timestamps: true,
    }
  );

  return dmwoResponses;
};

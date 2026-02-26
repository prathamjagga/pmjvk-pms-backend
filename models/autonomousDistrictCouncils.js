"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class autonomousDistrictCouncils extends Model {
    static associate(models) {
      autonomousDistrictCouncils.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      autonomousDistrictCouncils.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
    }
  }

  autonomousDistrictCouncils.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
        allowNull: false,
      },
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "states",
          key: "Id",
        },
      },
      districtId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "districts",
          key: "Id",
        },
      },
      msdpLocalBodyTypeId: DataTypes.INTEGER,
      localBodyCode: DataTypes.INTEGER,
      localBodyName: DataTypes.STRING,
      createdBy: DataTypes.INTEGER,
      updatedBy: DataTypes.INTEGER,
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
      isActive: DataTypes.BOOLEAN,
    },
    {
      sequelize,
      modelName: "autonomousDistrictCouncils",
      tableName: "autonomousDistrictCouncils",
      timestamps: false,
    }
  );

  return autonomousDistrictCouncils;
};


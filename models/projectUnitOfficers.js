"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectUnitOfficers extends Model {
    static associate(models) {
      projectUnitOfficers.belongsTo(models.projectUnitDetails, {
        foreignKey: "projectUnitId",
        as: "projectUnit",
      });
      projectUnitOfficers.belongsTo(models.users, {
        foreignKey: "officerId",
        as: "officer",
      });
    }
  }

  projectUnitOfficers.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      projectUnitId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      officerId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      officerType: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectUnitOfficers",
      tableName: "projectUnitOfficers",
      timestamps: true,
    }
  );

  return projectUnitOfficers;
};

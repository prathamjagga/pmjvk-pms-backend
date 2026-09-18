"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectMajorInitiativeTypes extends Model {
    static associate(models) {
      projectMajorInitiativeTypes.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
      projectMajorInitiativeTypes.belongsTo(models.majorInitiativeTypes, {
        foreignKey: "majorInitiativeTypeId",
        as: "majorInitiativeType",
      });
    }
  }

  projectMajorInitiativeTypes.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      majorInitiativeTypeId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "projectMajorInitiativeTypes",
      tableName: "projectMajorInitiativeTypes",
      timestamps: true,
    }
  );

  return projectMajorInitiativeTypes;
};

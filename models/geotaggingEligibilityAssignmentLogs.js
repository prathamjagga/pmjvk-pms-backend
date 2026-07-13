"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class geotaggingEligibilityAssignmentLogs extends Model {
    static associate(models) {
      geotaggingEligibilityAssignmentLogs.belongsTo(models.users, {
        foreignKey: "actorId",
        as: "actor",
      });
    }
  }

  geotaggingEligibilityAssignmentLogs.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      actorId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      action: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      unitCount: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      unitIds: {
        type: DataTypes.ARRAY(DataTypes.STRING(15)),
        allowNull: false,
        defaultValue: [],
      },
      reason: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      notes: {
        type: DataTypes.TEXT,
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
      modelName: "geotaggingEligibilityAssignmentLogs",
      tableName: "geotaggingEligibilityAssignmentLogs",
      timestamps: true,
    }
  );

  return geotaggingEligibilityAssignmentLogs;
};

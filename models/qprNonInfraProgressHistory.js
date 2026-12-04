"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class qprNonInfraProgressHistory extends Model {
    static associate(models) {
      qprNonInfraProgressHistory.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
    }
  }

  qprNonInfraProgressHistory.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      notStarted: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      workStarted: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      completed: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      functional: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      updatedBy: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      updatedByName: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      sequelize,
      modelName: "qprNonInfraProgressHistory",
      tableName: "qprNonInfraProgressHistory",
      timestamps: false,
    }
  );

  return qprNonInfraProgressHistory;
};

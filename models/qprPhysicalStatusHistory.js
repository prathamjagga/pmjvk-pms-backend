"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class qprPhysicalStatusHistory extends Model {
    static associate(models) {
      qprPhysicalStatusHistory.belongsTo(models.projectUnitDetails, {
        foreignKey: "unitId",
        as: "unit",
      });
    }
  }

  qprPhysicalStatusHistory.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      unitId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      fromStatus: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      toStatus: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      changedBy: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      changedByName: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      changedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
    },
    {
      sequelize,
      modelName: "qprPhysicalStatusHistory",
      tableName: "qprPhysicalStatusHistory",
      timestamps: false,
    }
  );

  return qprPhysicalStatusHistory;
};

"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class dmwoAssetVerifications extends Model {
    static associate(models) {
      dmwoAssetVerifications.belongsTo(models.projectUnitDetails, {
        foreignKey: "unitId",
        as: "unit",
      });
      dmwoAssetVerifications.belongsTo(models.users, {
        foreignKey: "submittedBy",
        as: "submitter",
      });
    }
  }

  dmwoAssetVerifications.init(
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
      answers: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: {},
      },
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "DRAFT",
      },
      declarationConfirmed: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      submittedAt: DataTypes.DATE,
      submittedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "dmwoAssetVerifications",
      tableName: "dmwoAssetVerifications",
      timestamps: true,
    }
  );

  return dmwoAssetVerifications;
};

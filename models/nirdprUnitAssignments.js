"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class nirdprUnitAssignments extends Model {
    static associate(models) {
      nirdprUnitAssignments.belongsTo(models.users, {
        foreignKey: "userId",
        as: "user",
      });
      nirdprUnitAssignments.belongsTo(models.users, {
        foreignKey: "assignedBy",
        as: "assigner",
      });
      nirdprUnitAssignments.belongsTo(models.projectUnitDetails, {
        foreignKey: "projectUnitId",
        as: "unit",
      });
    }
  }

  nirdprUnitAssignments.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      userId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      projectUnitId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      assignedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "nirdprUnitAssignments",
      tableName: "nirdprUnitAssignments",
      timestamps: true,
    }
  );

  return nirdprUnitAssignments;
};

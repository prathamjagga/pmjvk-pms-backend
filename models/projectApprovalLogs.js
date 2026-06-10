"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectApprovalLogs extends Model {
    static associate(models) {
      projectApprovalLogs.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
      projectApprovalLogs.belongsTo(models.users, {
        foreignKey: "actorId",
        as: "actor",
      });
      projectApprovalLogs.belongsTo(models.roles, {
        foreignKey: "actorRoleId",
        as: "actorRole",
      });
      projectApprovalLogs.belongsTo(models.projectBatches, {
        foreignKey: "batchId",
        as: "batch",
      });
    }
  }

  projectApprovalLogs.init(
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
      action: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      levelIndex: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      previousStatus: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      newStatus: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      actorId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      actorRoleId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      batchId: {
        type: DataTypes.STRING(15),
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
      modelName: "projectApprovalLogs",
      tableName: "projectApprovalLogs",
    }
  );

  return projectApprovalLogs;
};

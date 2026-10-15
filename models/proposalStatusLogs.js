"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class proposalStatusLogs extends Model {
    static associate(models) {
      proposalStatusLogs.belongsTo(models.projects, {
        foreignKey: "proposalId",
        as: "proposal",
      });
      proposalStatusLogs.belongsTo(models.refStatuses, {
        foreignKey: "previousRefStatusId",
        as: "previousStatus",
      });
      proposalStatusLogs.belongsTo(models.refStatuses, {
        foreignKey: "newRefStatusId",
        as: "newStatus",
      });
      proposalStatusLogs.belongsTo(models.users, {
        foreignKey: "actorId",
        as: "actor",
      });
      proposalStatusLogs.belongsTo(models.roles, {
        foreignKey: "actorRoleId",
        as: "actorRole",
      });
      proposalStatusLogs.belongsTo(models.projectBatches, {
        foreignKey: "batchId",
        as: "batch",
      });
    }
  }

  proposalStatusLogs.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      proposalId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      action: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      previousRefStatusId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      newRefStatusId: {
        type: DataTypes.STRING(15),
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
      actorLevel: {
        type: DataTypes.STRING(30),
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
      modelName: "proposalStatusLogs",
      tableName: "proposalStatusLogs",
    }
  );

  return proposalStatusLogs;
};

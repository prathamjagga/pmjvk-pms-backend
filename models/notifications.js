"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class notifications extends Model {
    static associate(models) {
      notifications.belongsTo(models.users, { foreignKey: "userId", as: "user" });
      notifications.belongsTo(models.users, { foreignKey: "createdBy", as: "creator" });
    }
  }

  notifications.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      title: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      message: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      type: {
        type: DataTypes.STRING(80),
        allowNull: true,
      },
      entityType: {
        type: DataTypes.STRING(80),
        allowNull: true,
      },
      entityId: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      meta: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      isRead: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      readAt: {
        type: DataTypes.DATE,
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
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      sequelize,
      modelName: "notifications",
      tableName: "notifications",
      timestamps: true,
    }
  );

  return notifications;
};

"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class auditLog extends Model {}

  auditLog.init(
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      action: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      userId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      ip: {
        type: DataTypes.STRING(45),
        allowNull: true,
      },
      meta: {
        type: DataTypes.JSONB,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "auditLog",
      tableName: "auditLogs",
      updatedAt: false,
    }
  );

  return auditLog;
};

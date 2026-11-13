"use strict";
const { Model } = require("sequelize");

// Earlier values of updated/deleted rows — written in the background by utils/changeLogger.js.
module.exports = (sequelize, DataTypes) => {
  class dataChangeLog extends Model {}

  dataChangeLog.init(
    {
      id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
      action: { type: DataTypes.STRING(30), allowNull: false },
      tableName: { type: DataTypes.STRING(100), allowNull: false },
      modelName: { type: DataTypes.STRING(100), allowNull: true },
      primaryKey: { type: DataTypes.JSONB, allowNull: true },
      before: { type: DataTypes.JSONB, allowNull: true },
      after: { type: DataTypes.JSONB, allowNull: true },
      note: { type: DataTypes.TEXT, allowNull: true },
      requestId: { type: DataTypes.STRING(36), allowNull: true },
      userId: { type: DataTypes.STRING(15), allowNull: true },
      username: { type: DataTypes.STRING(100), allowNull: true },
      actorType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "user" },
      method: { type: DataTypes.STRING(10), allowNull: true },
      url: { type: DataTypes.STRING(500), allowNull: true },
      ip: { type: DataTypes.STRING(45), allowNull: true },
      changedAt: { type: DataTypes.DATE, allowNull: false },
    },
    {
      sequelize,
      modelName: "dataChangeLog",
      tableName: "dataChangeLogs",
      updatedAt: false,
    }
  );

  return dataChangeLog;
};

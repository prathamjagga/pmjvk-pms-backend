"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class voucherQueryLogs extends Model {
    static associate(models) {
      voucherQueryLogs.belongsTo(models.vouchers, {
        foreignKey: "voucherId",
        as: "voucher",
      });
      voucherQueryLogs.belongsTo(models.users, {
        foreignKey: "queriedBy",
        as: "querier",
      });
      voucherQueryLogs.hasMany(models.voucherQueryMessages, {
        foreignKey: "queryUniqueId",
        sourceKey: "queryUniqueId",
        as: "messages",
      });
    }
  }

  voucherQueryLogs.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      queryUniqueId: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      voucherId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      level: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      queriedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      queryText: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      queryRaisedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      queryResponse: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      queryRespondedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      status: {
        type: DataTypes.STRING(25),
        allowNull: false,
        defaultValue: "Raised", // Raised, Responded, Cancelled, Closed
      },
    },
    {
      sequelize,
      modelName: "voucherQueryLogs",
      tableName: "voucherQueryLogs",
    }
  );

  return voucherQueryLogs;
};

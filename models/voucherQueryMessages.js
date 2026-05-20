"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class voucherQueryMessages extends Model {
    static associate(models) {
      voucherQueryMessages.belongsTo(models.vouchers, {
        foreignKey: "voucherId",
        as: "voucher",
      });
      voucherQueryMessages.belongsTo(models.users, {
        foreignKey: "senderId",
        as: "sender",
      });
      voucherQueryMessages.belongsTo(models.voucherQueryLogs, {
        foreignKey: "queryUniqueId",
        targetKey: "queryUniqueId",
        as: "queryLog",
      });
    }
  }

  voucherQueryMessages.init(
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
      },
      voucherId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      senderId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      senderRole: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      message: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "voucherQueryMessages",
      tableName: "voucherQueryMessages",
    }
  );

  return voucherQueryMessages;
};

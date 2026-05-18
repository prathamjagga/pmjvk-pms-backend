"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class voucherApprovals extends Model {
    static associate(models) {
      voucherApprovals.belongsTo(models.vouchers, {
        foreignKey: "voucherId",
        as: "voucher",
      });
      voucherApprovals.belongsTo(models.users, {
        foreignKey: "approvedBy",
        as: "approver",
      });
      voucherApprovals.belongsTo(models.users, {
        foreignKey: "queriedBy",
        as: "querier",
      });
    }
  }

  voucherApprovals.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      voucherId: { type: DataTypes.STRING(15), allowNull: false },
      level: { type: DataTypes.STRING(50), allowNull: false }, // e.g., "L1", "L2"
      status: { type: DataTypes.STRING(25), defaultValue: "Waiting" },
      approvedBy: { type: DataTypes.STRING(15), allowNull: true },
      remarks: { type: DataTypes.TEXT, allowNull: true },
      actionDate: { type: DataTypes.DATEONLY, allowNull: true },
      queryRaisedAt: { type: DataTypes.DATE, allowNull: true },
      queriedBy: { type: DataTypes.STRING(15), allowNull: true },
      queryResponse: { type: DataTypes.TEXT, allowNull: true },
      queryRespondedAt: { type: DataTypes.DATE, allowNull: true },
      queryUniqueId: { type: DataTypes.STRING(50), allowNull: true },
    },
    {
      sequelize,
      modelName: "voucherApprovals",
      tableName: "voucherApprovals",
    }
  );

  return voucherApprovals;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class voucherDeductions extends Model {
    static associate(models) {
      voucherDeductions.belongsTo(models.vouchers, {
        foreignKey: "voucherId",
        as: "voucher",
      });
      voucherDeductions.belongsTo(models.headDeductions, {
        foreignKey: "headDeductionId",
        as: "headDeduction",
      });
    }
  }

  voucherDeductions.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      voucherId: { type: DataTypes.STRING(15), allowNull: false },
      headDeductionId: { type: DataTypes.STRING(15), allowNull: false },
      deductionAmount: { type: DataTypes.DECIMAL(20, 4), allowNull: false },
    },
    {
      sequelize,
      modelName: "voucherDeductions",
      tableName: "voucherDeductions",
    }
  );

  return voucherDeductions;
};

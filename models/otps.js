"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class otps extends Model {
    static associate(models) {}
  }

  otps.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },

      phoneNumber: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },

      otp: {
        type: DataTypes.STRING(6),
        allowNull: false,
      },

      isUsed: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
      },

      expiresAt: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: "otps",
      tableName: "otps",
    }
  );

  return otps;
};

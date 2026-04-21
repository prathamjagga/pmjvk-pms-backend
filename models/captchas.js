"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class captchas extends Model {
    static associate() {}
  }

  captchas.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      captchaText: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      captchaExpiryTime: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "captchas",
      tableName: "captchas",
      timestamps: true,
    }
  );

  return captchas;
};

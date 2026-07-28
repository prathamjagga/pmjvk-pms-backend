"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class interestRemit extends Model {
    static associate(models) {
      interestRemit.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      interestRemit.belongsTo(models.users, {
        foreignKey: "createdBy",
        as: "creator",
      });
      interestRemit.belongsTo(models.users, {
        foreignKey: "updatedBy",
        as: "updater",
      });
    }
  }

  interestRemit.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      amount: DataTypes.DECIMAL(20, 4),
      remittanceDate: DataTypes.DATEONLY,
      stateId: DataTypes.STRING(15),
      sanctionNo: DataTypes.STRING(255),
      remarks: DataTypes.TEXT,
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "interestRemit",
      tableName: "interestRemit",
      timestamps: true,
    }
  );

  return interestRemit;
};

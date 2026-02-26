"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class hq extends Model {
    static associate(models) {
      hq.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      hq.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
    }
  }

  hq.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
        allowNull: false,
      },
      name: DataTypes.STRING,
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "states",
          key: "Id",
        },
      },
      districtId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "districts",
          key: "Id",
        },
      },
      createdBy: DataTypes.INTEGER,
      updatedBy: DataTypes.INTEGER,
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
      type: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "hq",
      tableName: "hq",
      timestamps: false,
    }
  );

  return hq;
};


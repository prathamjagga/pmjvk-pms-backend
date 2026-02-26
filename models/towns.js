"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class towns extends Model {
    static associate(models) {
      towns.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      towns.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
      towns.belongsTo(models.blocks, {
        foreignKey: "blockId",
        as: "block",
      });
    }
  }

  towns.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
        allowNull: false,
      },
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
      blockId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "blocks",
          key: "Id",
        },
      },
      name: DataTypes.STRING,
      code: DataTypes.INTEGER,
      msdpLocalBodyTypeId: DataTypes.INTEGER,
      localBodyCode: DataTypes.INTEGER,
      localBodyName: DataTypes.STRING,
      totalMinorityPopulation: DataTypes.FLOAT,
      totalMinorityPercentage: DataTypes.FLOAT,
      muslimsPopulation: DataTypes.FLOAT,
      christiansPopulation: DataTypes.FLOAT,
      sikhsPopulation: DataTypes.FLOAT,
      buddhistsPopulation: DataTypes.FLOAT,
      jainsPopulation: DataTypes.FLOAT,
      type: DataTypes.INTEGER,
      createdBy: DataTypes.INTEGER,
      updatedBy: DataTypes.INTEGER,
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
      isActive: DataTypes.BOOLEAN,
    },
    {
      sequelize,
      modelName: "towns",
      tableName: "towns",
      timestamps: false,
    }
  );

  return towns;
};


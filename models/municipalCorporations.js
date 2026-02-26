"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class municipalCorporations extends Model {
    static associate(models) {
      municipalCorporations.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      municipalCorporations.belongsTo(models.districts, {
        foreignKey: "districtId",
        as: "district",
      });
    }
  }

  municipalCorporations.init(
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
      msdpLocalBodyTypeId: DataTypes.INTEGER,
      localBodyCode: DataTypes.INTEGER,
      localBodyName: DataTypes.STRING,
      createdBy: DataTypes.INTEGER,
      updatedBy: DataTypes.INTEGER,
      createdAt: DataTypes.DATE,
      updatedAt: DataTypes.DATE,
      isActive: DataTypes.BOOLEAN,
    },
    {
      sequelize,
      modelName: "municipalCorporations",
      tableName: "municipalCorporations",
      timestamps: false,
    }
  );

  return municipalCorporations;
};


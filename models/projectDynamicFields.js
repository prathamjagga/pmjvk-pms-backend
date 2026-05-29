"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectDynamicFields extends Model {
    static associate(models) {
      projectDynamicFields.belongsTo(models.sectors, {
        foreignKey: "sectorId",
        as: "sector",
      });
      projectDynamicFields.belongsTo(models.projectTypes, {
        foreignKey: "projectTypeId",
        as: "projectType",
      });
      projectDynamicFields.belongsTo(models.projectSubTypes, {
        foreignKey: "projectSubTypeId",
        as: "projectSubType",
      });
    }
  }

  projectDynamicFields.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      sectorId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      projectTypeId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      projectSubTypeId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      fieldName: {
        type: DataTypes.STRING(500),
        allowNull: true,
      },
      fieldType: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      isRequired: {
        type: DataTypes.BOOLEAN,
        allowNull: true,
      },
      maxNumericValue: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: true,
      },
      maxLength: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      options: {
        type: DataTypes.ARRAY(DataTypes.STRING),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "projectDynamicFields",
      tableName: "projectDynamicFields",
    }
  );

  return projectDynamicFields;
};

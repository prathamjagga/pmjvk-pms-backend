"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class pfmsFinancialDetails extends Model {
    static associate(models) {
      pfmsFinancialDetails.belongsTo(models.pfmsData, {
        foreignKey: "rowId",
        as: "pfmsData",
      });
      pfmsFinancialDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
    }
  }

  pfmsFinancialDetails.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
        allowNull: false,
      },
      rowId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      projectId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      amount: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: true,
      },
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "pfmsFinancialDetails",
      tableName: "pfmsFinancialDetails",
      timestamps: true,
    }
  );
  return pfmsFinancialDetails;
};

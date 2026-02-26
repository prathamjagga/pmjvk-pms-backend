"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class administrativeSanctions extends Model {
    static associate(models) {
      administrativeSanctions.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "project",
      });
    }
  }

  administrativeSanctions.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      sanctionDocumentPdfPath: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      sanctionDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      sanctionAmount: {
        type: DataTypes.FLOAT,
        allowNull: true,
      },
      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      releaseDate: DataTypes.STRING(25),
      sanctionNumber: DataTypes.STRING,
      ifdNumber: DataTypes.STRING,
      ifdDetails: DataTypes.STRING,
      relType: DataTypes.INTEGER,
      installment: DataTypes.INTEGER,
      allocatedAmount: DataTypes.FLOAT,
      remarks: DataTypes.TEXT,
      year: DataTypes.STRING(25),
      statusRelease: DataTypes.INTEGER,
      createdBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      updatedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "administrativeSanctions",
      tableName: "administrativeSanctions",
    }
  );

  return administrativeSanctions;
};

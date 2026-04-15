"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectContractorBankDetails extends Model {
    static associate(models) {
      projectContractorBankDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
    }
  }

  projectContractorBankDetails.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
        unique: true,
      },
      contractorName: DataTypes.STRING(300),
      bankName: DataTypes.STRING(300),
      ifscCode: DataTypes.STRING(100),
      branchName: DataTypes.STRING(200),
    },
    {
      sequelize,
      modelName: "projectContractorBankDetails",
      tableName: "projectContractorBankDetails",
    }
  );

  return projectContractorBankDetails;
};


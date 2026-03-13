"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectTenderDetails extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectTenderDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
      projectTenderDetails.belongsTo(models.tenderTypes, {
        foreignKey: "tenderTypeId",
        as: "tenderType",
      });
      projectTenderDetails.belongsTo(models.tenderStatuses, {
        foreignKey: "tenderStatusId",
        as: "tenderStatus",
      });
    }
  }

  projectTenderDetails.init(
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

      tenderReferenceNumber: DataTypes.STRING,
      tenderTypeId: DataTypes.STRING(15),
      estimatedCost: DataTypes.DECIMAL(20, 4),
      emdAmt: DataTypes.DECIMAL(20, 4),
      bidSubmnDate: DataTypes.DATEONLY,
      bidOpeningData: DataTypes.DATEONLY,
      tenderStatusId: DataTypes.STRING(15),
      remarks: DataTypes.TEXT,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectTenderDetails",
      tableName: "projectTenderDetails",
    }
  );

  return projectTenderDetails;
};


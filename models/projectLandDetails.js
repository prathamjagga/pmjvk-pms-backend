"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectLandDetails extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectLandDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
      projectLandDetails.belongsTo(models.landAreaUnits, {
        foreignKey: "landAreaUnitId",
        as: "landAreaUnit",
      });
    }
  }

  projectLandDetails.init(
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

      isLandAvailable: DataTypes.BOOLEAN,
      isLandInPossession: DataTypes.BOOLEAN,
      requiredLandFullyAcquired: DataTypes.STRING,
      landArea: DataTypes.FLOAT,
      landAreaUnitId: DataTypes.STRING(15),
      landRemAcqPercent: DataTypes.FLOAT,
      likelyDatePendingLandAcq: DataTypes.DATE,
      isRightOfWayApplicable: DataTypes.BOOLEAN,
      rightOfWayAvl: DataTypes.FLOAT,
      scheduledStartDate: DataTypes.DATE,
      actualStartDate: DataTypes.DATE,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectLandDetails",
      tableName: "projectLandDetails",
    }
  );

  return projectLandDetails;
};


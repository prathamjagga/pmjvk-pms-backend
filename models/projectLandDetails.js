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
      landArea: DataTypes.DECIMAL(20, 4),
      landAreaUnitId: DataTypes.STRING(15),
      landRemAcqPercent: DataTypes.DECIMAL(20, 4),
      likelyDatePendingLandAcq: DataTypes.DATEONLY,
      isRightOfWayApplicable: DataTypes.BOOLEAN,
      rightOfWayAvl: DataTypes.DECIMAL(20, 4),
      scheduledStartDate: DataTypes.DATEONLY,
      actualStartDate: DataTypes.DATEONLY,
      landOwnedBy: DataTypes.STRING(100),
      isFreeFromEncumrance: DataTypes.BOOLEAN,
      isDisputedLand: DataTypes.BOOLEAN,
      legacyId: DataTypes.INTEGER,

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


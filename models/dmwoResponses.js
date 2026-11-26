"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class dmwoResponses extends Model {
    static associate(models) {
      dmwoResponses.belongsTo(models.projectUnitDetails, {
        foreignKey: "unitId",
        as: "unit",
      });
    }
  }

  dmwoResponses.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        primaryKey: true,
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
      },
      unitId: {
        type: DataTypes.STRING(15),
        allowNull: false,
        unique: true,
      },
      sanctionedPurpose: DataTypes.TEXT,
      responsibleDepartment: DataTypes.TEXT,
      locationSourceDocumentsChecked: DataTypes.STRING(100),
      handoverDate: DataTypes.DATEONLY,
      operationalStatus: DataTypes.STRING(100),
      structureServiceSpaceUsable: DataTypes.STRING(100),
      structureServiceSpaceUsableRemarks: DataTypes.TEXT,
      structureServciceSpaceUsablePhotoPath: DataTypes.TEXT,
      electricityAvailable: DataTypes.STRING(100),
      electricityAvailableRemarks: DataTypes.TEXT,
      electricityAvailablePhotoPath: DataTypes.TEXT,
      requiredFurniture: DataTypes.STRING(100),
      requiredFurnitureRemarks: DataTypes.TEXT,
      requiredFurniturePhotoPath: DataTypes.TEXT,
      safeBarrierFree: DataTypes.STRING(100),
      safeBarrierFreeRemarks: DataTypes.TEXT,
      safeBarrierFreePhotoPath: DataTypes.TEXT,
      permanentBilingual: DataTypes.STRING(100),
      permanentBilingualRemarks: DataTypes.TEXT,
      permanentBilingualPhotoPath: DataTypes.TEXT,
      enroachmentUnauthorizedUse: DataTypes.STRING(100),
      enroachmentUnauthorizedUseRemarks: DataTypes.TEXT,
      enroachmentUnauthorizedUsePhotoPath: DataTypes.TEXT,
      observedQuality: DataTypes.STRING(100),
      observedQualityRemarks: DataTypes.TEXT,
      latitude: DataTypes.DECIMAL(9, 6),
      longitude: DataTypes.DECIMAL(9, 6),
      currentStatus: DataTypes.STRING(200),
      responseOrEvidence: DataTypes.TEXT,
      actualUseValue: DataTypes.TEXT,
      actualUseSource: DataTypes.TEXT,
      actualUsePhotoPath: DataTypes.TEXT,
      overallUtilisation: DataTypes.STRING(100),
      gapsArray: DataTypes.JSONB,
      tool1Submitted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      tool2Submitted: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      sequelize,
      modelName: "dmwoResponses",
      tableName: "dmwoResponses",
      timestamps: true,
    }
  );

  return dmwoResponses;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectContactDetails extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectContactDetails.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
      projectContactDetails.belongsTo(models.organizationTypes, {
        foreignKey: "organizationTypeId",
        as: "organizationType",
      });
      projectContactDetails.belongsTo(models.promoterTypes, {
        foreignKey: "promoterTypeId",
        as: "promoterType",
      });
      projectContactDetails.belongsTo(models.lineMinisteries, {
        foreignKey: "implementingLineMinistryId",
        as: "implementingLineMinistry",
      });
    }
  }

  projectContactDetails.init(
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

      // Foreign keys (UUID strings, length 15)
      organizationTypeId: DataTypes.STRING(15),
      promoterTypeId: DataTypes.STRING(15),
      implementingLineMinistryId: DataTypes.STRING(15),

      // Contact / organization details
      promoterName: DataTypes.STRING,
      websiteURL: DataTypes.STRING,
      divisionName: DataTypes.STRING,
      userAccountEmail: DataTypes.STRING,
      userAccountName: DataTypes.STRING,
      contactPersonName: DataTypes.STRING,
      contactPersonEmail: DataTypes.STRING,
      contactPhone: DataTypes.STRING,
      contactPersonDesignation: DataTypes.STRING,

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectContactDetails",
      tableName: "projectContactDetails",
    }
  );

  return projectContactDetails;
};


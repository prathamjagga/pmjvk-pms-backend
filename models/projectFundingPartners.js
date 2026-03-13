"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectFundingPartners extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectFundingPartners.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
    }
  }

  projectFundingPartners.init(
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
      },

      name: DataTypes.STRING,
      fundingValue: DataTypes.DECIMAL(20, 4),

      // Audit
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectFundingPartners",
      tableName: "projectFundingPartners",
    }
  );

  return projectFundingPartners;
};

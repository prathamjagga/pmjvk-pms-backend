"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class milestoneAttachments extends Model {
    static associate(models) {
      milestoneAttachments.belongsTo(models.projectMilestones, {
        foreignKey: "milestoneId",
      });
    }
  }

  milestoneAttachments.init(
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

      milestoneId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },

      status: {
        type: DataTypes.STRING(25),
        allowNull: true,
      },

      type: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },

      filePath: {
        type: DataTypes.TEXT,
        allowNull: false,        // ✅ REQUIRED
      },
    },
    {
      sequelize,
      modelName: "milestoneAttachments",
      tableName: "milestoneAttachments",
      timestamps: true,         // ✅ REQUIRED
    }
  );

  return milestoneAttachments;
};

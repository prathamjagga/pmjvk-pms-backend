"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class attachments extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
       attachments.belongsTo(models.projectMilestones, {
        foreignKey: "entityId",
                as: "attachments",
      });
      attachments.belongsTo(models.users, {
        foreignKey: "createdBy",
                as: "uploadedBy",
      });
    }
  }

  attachments.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      entityId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      entityType: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      attachmentType: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      name: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      path: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      sourceUrl: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      lat: DataTypes.DECIMAL(9, 6),
      lng: DataTypes.DECIMAL(9, 6),
      createdBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      updatedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      status: {
        type: DataTypes.STRING(30),
        allowNull: true,
      },
      progress: {
        type: DataTypes.STRING(3),
        allowNull: true,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "attachments",
      tableName: "attachments",
    }
  );

  return attachments;
};

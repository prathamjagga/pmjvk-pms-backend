"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");
module.exports = (sequelize, DataTypes) => {
  class projectMilestones extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      projectMilestones.belongsTo(models.projects, {
        foreignKey: "projectId",
      });
      projectMilestones.hasMany(models.attachments, {
        foreignKey: "entityId",
        as: "attachments",
      });
    }
  }
  projectMilestones.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => {
          const randomId = utils.genrateUUI();
          return randomId;
        },
        primaryKey: true,
      },
      projectId: DataTypes.STRING(15),
      milestoneName: DataTypes.STRING(150),
      milestoneDescription: DataTypes.TEXT,
      milestoneStartDate: DataTypes.DATEONLY,
      milestoneTargetDate: DataTypes.DATEONLY,
      status: DataTypes.STRING(20),
      progress: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
      },
      cost: DataTypes.DECIMAL(20, 4),
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projectMilestones",
      tableName: "projectMilestones",
    }
  );
  return projectMilestones;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");
module.exports = (sequelize, DataTypes) => {
  class projects extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // define association here
      projects.hasMany(models.userProjects, {
        foreignKey: "projectId",
      });
      projects.hasMany(models.projectMilestones, {
        foreignKey: "projectId",
        as: "projectMilestones",
      });
    }
  }
  projects.init(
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
      projectUniqueId: DataTypes.STRING(12),
      districtId: DataTypes.STRING(15),
      sectorId: DataTypes.STRING(15),
      projectTypeId: DataTypes.STRING(15),
      status: DataTypes.STRING(25),
      unitCount: DataTypes.INTEGER,
      projectName: DataTypes.STRING(255),
      lat: DataTypes.DECIMAL(9, 6),
      lng: DataTypes.DECIMAL(9, 6),
      address: DataTypes.TEXT,
      createdBy: DataTypes.STRING(15),
      updatedBy: DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "projects",
      tableName: "projects",
    }
  );
  return projects;
};

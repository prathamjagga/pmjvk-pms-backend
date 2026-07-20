"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class userProjects extends Model {
    static associate(models) {
      userProjects.belongsTo(models.projects, {
        foreignKey: "projectId",
        as: "projects"
      });
      userProjects.belongsTo(models.projectUnitDetails, {
        foreignKey: "projectId",
        as: "unitDetails"
      });
      userProjects.belongsTo(models.users, {
        foreignKey: "userId",
      });
    }
  }

  userProjects.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },

      userId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },

      projectId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },

      status: {
        type: DataTypes.STRING(25),
        defaultValue: "Assigned",
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      remarks: DataTypes.TEXT,
          isFunctional: {
            type: DataTypes.BOOLEAN,
          },
          isManu: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      sequelize,
      modelName: "userProjects",
      tableName: "userProjects",
    }
  );

  return userProjects;
};

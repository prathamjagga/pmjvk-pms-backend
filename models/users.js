"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class users extends Model {
    static associate(models) {
      users.hasMany(models.userProjects, {
        foreignKey: "userId",
      });
    }
  }

  users.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },

      phoneNumber: {
        type: DataTypes.STRING(15),
        allowNull: false,
        unique: true,
      },

      name: DataTypes.STRING(150),

      isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },
       profilePath: {
        type: DataTypes.TEXT,
      },
    },
    {
      sequelize,
      modelName: "users",
      tableName: "users",
    }
  );

  return users;
};

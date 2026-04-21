"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class users extends Model {
    static associate(models) {
      // Define associations here
      users.belongsTo(models.roles, { foreignKey: "roleId", as: "role" });
      users.belongsTo(models.states, { foreignKey: "stateId", as: "state" });
      users.belongsTo(models.districts, { foreignKey: "districtId", as: "district" });
      users.belongsTo(models.blocks, { foreignKey: "blockId", as: "block" });

      users.hasMany(models.userProjects, {
        foreignKey: "userId",
        as: "userProjects"
      });
    }
  }

  users.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      firstName: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      lastName: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      name: {
        type: DataTypes.STRING(150),
        allowNull: true,
      },
      username: {
        type: DataTypes.STRING(255),
        allowNull: true,
        unique: true,
      },
      email: {
        type: DataTypes.STRING(150),
        allowNull: true,
        unique: true,
      },
      phoneNumber: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
      },
      passwordHash: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      roleId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "roles",
          key: "Id",
        },
      },
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "states",
          key: "Id",
        },
      },
      districtId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "districts",
          key: "Id",
        },
      },
      blockId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "blocks",
          key: "Id",
        },
      },
      profilePath: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      lastCaptchaText: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      captchaExpiryTime: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },
    },
    {
      sequelize,
      modelName: "users",
      tableName: "users",
      timestamps: true,
    }
  );

  return users;
};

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

      users.hasMany(
        models.tpqcProjectAllocations,
        {
          foreignKey: "userId",
          as: "tpqcProjectAllocations",
        }
      );

      users.hasMany(
        models.tpqcProjectAllocations,
        {
          foreignKey: "assignedBy",
          as: "tpqcAssignedProjects",
        }
      );
      users.hasMany(models.projectUnitOfficers, {
        foreignKey: "officerId",
        as: "projectUnitOfficerAssignments",
      });
      users.belongsTo(models.cgos, {
        foreignKey: "cgoId",
        as: "cgo",
      });
      users.hasMany(models.nirdprUnitAssignments, {
        foreignKey: "userId",
        as: "nirdprUnitAssignments",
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
        type: DataTypes.TEXT,
        allowNull: true,
      },
      lastName: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      name: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      username: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      email: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      phoneNumber: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      legacyId: DataTypes.INTEGER,
      alternateEmailId: DataTypes.TEXT,
      designation: DataTypes.TEXT,
      department: DataTypes.TEXT,
      nodelOfficerName: DataTypes.TEXT,
      gender: DataTypes.SMALLINT,
      userType: DataTypes.INTEGER,
      userRights: DataTypes.TEXT,
      status: DataTypes.INTEGER,
      central: DataTypes.TEXT,
      lastLogin: DataTypes.TEXT,
      token: DataTypes.TEXT,
      passUpdatedCount: DataTypes.TEXT,
      numLoginFailDateTime: DataTypes.TEXT,
      isFirst: DataTypes.SMALLINT,
      passwordHash: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      // bcrypt hash of the user's mobile PIN
      pinHash: {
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
      cgoId: {
        type: DataTypes.STRING(15),
        allowNull: true,
        references: {
          model: "cgos",
          key: "Id",
        },
      },
      profilePath: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
      },
      isDeleted: {
        type: DataTypes.SMALLINT,
        allowNull: false,
        defaultValue: 0,
      },
      passwordHistory: {
        type: DataTypes.JSONB,
        allowNull: true,
        defaultValue: null,
      },
      // Case II: incremented on logout to invalidate all previously issued JWTs
      tokenVersion: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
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

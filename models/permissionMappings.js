"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class permissionMappings extends Model {
    static associate(models) {
      permissionMappings.belongsTo(models.appPermissions, { foreignKey: "permissionId", as: "permission" });
      permissionMappings.belongsTo(models.roles, { foreignKey: "actorRoleId", as: "actorRole" });
      permissionMappings.belongsTo(models.roles, { foreignKey: "targetRoleId", as: "targetRole" });
    }
  }

  permissionMappings.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      permissionId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      actorRoleId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      targetRoleId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      scopeType: {
        type: DataTypes.STRING(40),
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "permissionMappings",
      tableName: "permissionMappings",
      timestamps: true,
    }
  );

  return permissionMappings;
};

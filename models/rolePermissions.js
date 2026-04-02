"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class rolePermissions extends Model {
    static associate(models) {
      rolePermissions.belongsTo(models.roles, { foreignKey: "roleId", as: "role" });
      rolePermissions.belongsTo(models.appModules, { foreignKey: "moduleId", as: "module" });
      rolePermissions.belongsTo(models.appPermissions, { foreignKey: "permissionId", as: "permission" });
    }
  }

  rolePermissions.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        primaryKey: true,
        defaultValue: () => utils.genrateUUI(),
      },
      roleId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      moduleId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      permissionId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "rolePermissions",
      tableName: "rolePermissions",
      timestamps: true,
    }
  );

  return rolePermissions;
};

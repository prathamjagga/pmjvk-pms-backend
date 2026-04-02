"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class appPermissions extends Model {
        static associate(models) {
            appPermissions.belongsTo(models.appModules, { foreignKey: "moduleId", as: "module" });
            appPermissions.hasMany(models.rolePermissions, { foreignKey: "permissionId", as: "rolePermissions" });
        }
    }

    appPermissions.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
            },
            moduleId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
            slug: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
            },
            isActive: {
                type: DataTypes.BOOLEAN,
                defaultValue: true,
            },
        },
        {
            sequelize,
            modelName: "appPermissions",
            tableName: "appPermissions",
        }
    );

    return appPermissions;
};

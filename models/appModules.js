"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class appModules extends Model {
        static associate(models) {
            appModules.hasMany(models.appPermissions, { foreignKey: "moduleId", as: "permissions" });
            appModules.hasMany(models.rolePermissions, { foreignKey: "moduleId", as: "rolePermissions" });
        }
    }

    appModules.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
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
            icon: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
            order: {
                type: DataTypes.INTEGER,
                defaultValue: 0,
            },
            isActive: {
                type: DataTypes.BOOLEAN,
                defaultValue: true,
            },
        },
        {
            sequelize,
            modelName: "appModules",
            tableName: "appModules",
        }
    );

    return appModules;
};

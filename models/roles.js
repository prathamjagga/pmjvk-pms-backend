"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class roles extends Model {
        static associate(models) {
            roles.hasMany(models.users, { foreignKey: "roleId", as: "users" });
            roles.hasMany(models.rolePermissions, { foreignKey: "roleId", as: "rolePermissions" });
        }
    }

    roles.init(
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
                unique: true,
                // e.g. "field-officer", "district-officer", "state-officer", "admin", "central-officer"
            },

            label: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
                // e.g. "Field Officer", "District Officer", "State Officer", "Admin", "Central Officer"
            },

            description: {
                type: DataTypes.TEXT,
                allowNull: true,
            },

            isTPQA: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },

            isDefault: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
        },
        {
            sequelize,
            modelName: "roles",
            tableName: "roles",
        }
    );

    return roles;
};

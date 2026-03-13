"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class pqProjectTypes extends Model {
        static associate(models) {
            pqProjectTypes.belongsTo(models.projectTypes, {
                foreignKey: "projectTypeId",
                as: "projectType"
            });
        }
    }

    pqProjectTypes.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING(300),
                allowNull: false,
                unique: true
            },
            label: {
                type: DataTypes.STRING(300),
                allowNull: false,
                unique: true,
            },
            projectTypeId: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
        },
        {
            sequelize,
            modelName: "pqProjectTypes",
            tableName: "pqProjectTypes",
        }
    );
    return pqProjectTypes;
};

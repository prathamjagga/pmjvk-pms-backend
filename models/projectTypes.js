"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class projectTypes extends Model {
        static associate(models) {
            projectTypes.belongsTo(models.pqProjectTypes, {
                foreignKey: "pqProjectTypeId",
                as: "pqProjectType"
            });
            projectTypes.belongsTo(models.sectors, {
                foreignKey: "sectorId",
                as: "sector",
            });
            projectTypes.hasMany(models.projectSubTypes, {
                foreignKey: "projectTypeId",
                as: "projectSubTypes"
            });
        }
    }

    projectTypes.init(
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
            pqProjectTypeId: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
            sectorId: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
        },
        {
            sequelize,
            modelName: "projectTypes",
            tableName: "projectTypes",
        }
    );
    return projectTypes;
};

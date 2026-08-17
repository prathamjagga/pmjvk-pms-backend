"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class pqProjectTypes extends Model {
        static associate(models) {
            pqProjectTypes.belongsTo(models.sectors, {
                foreignKey: "sectorId",
                as: "sector"
            });
            pqProjectTypes.hasMany(models.projectTypes, {
                foreignKey: "pqProjectTypeId",
                as: "projectTypes"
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
            sectorId: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
            createdBy: DataTypes.TEXT,
            isDeleted: DataTypes.BOOLEAN,
            legacyId: DataTypes.INTEGER,
        },
        {
            sequelize,
            modelName: "pqProjectTypes",
            tableName: "pqProjectTypes",
        }
    );
    return pqProjectTypes;
};

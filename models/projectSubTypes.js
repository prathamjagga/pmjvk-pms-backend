"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class projectSubTypes extends Model {
        static associate(models) {
            projectSubTypes.belongsTo(models.projectTypes, {
                foreignKey: "projectTypeId",
                as: "projectType"
            });
        }
    }

    projectSubTypes.init(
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
            modelName: "projectSubTypes",
            tableName: "projectSubTypes",
        }
    );
    return projectSubTypes;
};

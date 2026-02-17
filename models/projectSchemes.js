"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class projectSchemes extends Model {
        static associate(models) {
            // define association here
        }
    }

    projectSchemes.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true
            },
            label: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
            },
        },
        {
            sequelize,
            modelName: "projectSchemes",
            tableName: "projectSchemes",
        }
    );
    return projectSchemes;
};

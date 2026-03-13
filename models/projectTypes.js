"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class projectTypes extends Model {
        static associate(models) {
            // define association here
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
        },
        {
            sequelize,
            modelName: "projectTypes",
            tableName: "projectTypes",
        }
    );
    return projectTypes;
};

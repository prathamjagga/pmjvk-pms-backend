"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class areaTypes extends Model {
        static associate(models) {
            // define association here
        }
    }

    areaTypes.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING(30),
                allowNull: false,
                unique: true
            },
            label: {
                type: DataTypes.STRING(30),
                allowNull: false,
                unique: true,
            },
        },
        {
            sequelize,
            modelName: "areaTypes",
            tableName: "areaTypes",
        }
    );
    return areaTypes;
};

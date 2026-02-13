"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class sectors extends Model {
        static associate(models) {

        }
    }

    sectors.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
            },

            name: {
                type: DataTypes.STRING(100),
                allowNull: false,
                unique: true,
            },
            label: {
                type: DataTypes.STRING(100),
                allowNull: false,
            },
        },
        {
            sequelize,
            modelName: "lineMinisteries",
            tableName: "lineMinisteries",
        }
    );

    return lineMinisteries;
};

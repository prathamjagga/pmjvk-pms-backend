"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tenderTypes extends Model {
        static associate(models) {
            // associations if needed
        }
    }

    tenderTypes.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },
            name: {
                type: DataTypes.STRING(30),
                allowNull: false,
                unique: true,
            },
            label: {
                type: DataTypes.STRING(30),
                allowNull: false,
                unique: true,
            },
        },
        {
            sequelize,
            modelName: "tenderTypes",
            tableName: "tenderTypes",
        }
    );

    return tenderTypes;
};

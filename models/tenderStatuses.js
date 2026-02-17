"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tenderStatuses extends Model {
        static associate(models) {

        }
    }

    tenderStatuses.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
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
            modelName: "tenderStatuses",
            tableName: "tenderStatuses",
        }
    );

    return tenderStatuses;
};

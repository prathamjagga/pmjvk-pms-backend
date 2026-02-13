"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class organizationTypes extends Model {
        static associate(models) {

        }
    }

    organizationTypes.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
            },

            name: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
            },
            label: {
                type: DataTypes.STRING(50),
                allowNull: false,
                unique: true,
            },
        },
        {
            sequelize,
            modelName: "organizationTypes",
            tableName: "organizationTypes",
        }
    );

    return organizationTypes;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class landAreaUnits extends Model {
        static associate(models) {
            // define association here
        }
    }

    landAreaUnits.init(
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
            },
        },
        {
            sequelize,
            modelName: "landAreaUnits",
            tableName: "landAreaUnits",
        }
    );
    return landAreaUnits;
};

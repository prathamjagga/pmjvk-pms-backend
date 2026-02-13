"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class districts extends Model {
        static associate(models) {
            // define association here
        }
    }

    districts.init(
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
        },
        {
            sequelize,
            modelName: "districts",
            tableName: "districts",
        }
    );
    return districts;
};

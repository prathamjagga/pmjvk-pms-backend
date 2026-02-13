"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class blocks extends Model {
        static associate(models) {
            // define association here
        }
    }

    blocks.init(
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
            modelName: "blocks",
            tableName: "blocks",
        }
    );
    return blocks;
};

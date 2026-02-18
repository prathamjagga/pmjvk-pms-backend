"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class districts extends Model {
        static associate(models) {
            districts.belongsTo(models.states, {
                foreignKey: "stateId",
                as: "state",
            });
            districts.hasMany(models.blocks, {
                foreignKey: "districtId",
                as: "blocks",
            });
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
                type: DataTypes.STRING(100),
                allowNull: false,
                unique: true
            },
            stateId: {
                type: DataTypes.STRING(15),
                allowNull: false,
                references: {
                    model: "states",
                    key: "Id",
                },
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

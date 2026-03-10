"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class sharingRatios extends Model {
        static associate(models) {
            sharingRatios.belongsTo(models.states, {
                foreignKey: "state_id",
                as: "state"
            });
        }
    }

    sharingRatios.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
            },
            state_share: {
                type: DataTypes.FLOAT,
                allowNull: true,
            },
            central_share: {
                type: DataTypes.FLOAT,
                allowNull: true,
            },
            state_id: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
            createdBy: DataTypes.STRING(15),
            updatedBy: DataTypes.STRING(15),
        },
        {
            sequelize,
            modelName: "sharingRatios",
            tableName: "sharingRatios",
        }
    );
    return sharingRatios;
};

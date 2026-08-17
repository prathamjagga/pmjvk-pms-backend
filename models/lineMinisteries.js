"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class lineMinisteries extends Model {
        static associate(models) {

        }
    }

    lineMinisteries.init(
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
                unique: true,
            },
            remarks: {
                type: DataTypes.TEXT,
                allowNull: true,
            },
            forwardedTo: {
                type: DataTypes.BIGINT,
                allowNull: true,
            },
            status: {
                type: DataTypes.INTEGER,
                allowNull: true,
            },
            commentId: {
                type: DataTypes.BIGINT,
                allowNull: true,
            },
            omDate: {
                type: DataTypes.STRING(50),
                allowNull: true,
            },
            legacyId: DataTypes.INTEGER,
        },
        {
            sequelize,
            modelName: "lineMinisteries",
            tableName: "lineMinisteries",
        }
    );

    return lineMinisteries;
};

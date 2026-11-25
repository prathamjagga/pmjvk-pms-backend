"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class states extends Model {
        static associate(models) {
            states.hasMany(models.districts, {
                foreignKey: "stateId",
                as: "districts",
            });
        }
    }

    states.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            name: {
                type: DataTypes.STRING(300),
                allowNull: false,
                unique: true
            },
            isUT: {
            type: DataTypes.INTEGER,
            field: "isUT",
        },
            stateCode: DataTypes.CHAR(2),
            shortName: DataTypes.TEXT,
            isDeleted: DataTypes.BOOLEAN,
            lat: DataTypes.DECIMAL(9, 6),
            lng: DataTypes.DECIMAL(9, 6),
            stateCategory: DataTypes.STRING(30),
            pmjvkSharingRatio: DataTypes.STRING(10),
            pmjvkSparshSharingRatio: DataTypes.STRING(10),
            pmjvkSlsCode: DataTypes.STRING(150),
            pmjvkBankName: DataTypes.STRING(200),
            pmjvkBankAccount: DataTypes.STRING(50),
            pmjvkIfscCode: DataTypes.STRING(20),
            legacyId: DataTypes.INTEGER,
        },
        {
            sequelize,
            modelName: "states",
            tableName: "states",
            timestamps: true,
        }
    );
    return states;
};

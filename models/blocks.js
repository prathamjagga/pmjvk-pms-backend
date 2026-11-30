"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class blocks extends Model {
        static associate(models) {
            // define association here
            blocks.belongsTo(models.districts, {
                foreignKey: "districtId",
                as: "district",
            });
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
                type: DataTypes.STRING(300),
                allowNull: false,
                unique: true
            },
            label: {
                type: DataTypes.STRING(300),
                allowNull: false,
            },
            districtId: {
                type: DataTypes.STRING(15),
                allowNull: true,
                references: {
                    model: "districts",
                    key: "Id",
                },
            },
            blockCode: DataTypes.TEXT,
            districtCode: DataTypes.TEXT,
            stateCode: DataTypes.TEXT,
            abpCode: DataTypes.TEXT,
            totalMinorityPopulation: DataTypes.FLOAT,
            totalMinorityPercentage: DataTypes.FLOAT,
            muslimsPopulation: DataTypes.FLOAT,
            christiansPopulation: DataTypes.FLOAT,
            sikhsPopulation: DataTypes.FLOAT,
            buddhistsPopulation: DataTypes.FLOAT,
            jainsPopulation: DataTypes.FLOAT,
            type: DataTypes.INTEGER,
            isABP: DataTypes.INTEGER,
            isAspirationalBlock: {
                type: DataTypes.BOOLEAN,
                defaultValue: false,
                allowNull: false,
            },
            lat: DataTypes.DECIMAL(9, 6),
            lng: DataTypes.DECIMAL(9, 6),
            legacyId: DataTypes.INTEGER,
        },
        {
            sequelize,
            modelName: "blocks",
            tableName: "blocks",
        }
    );
    return blocks;
};

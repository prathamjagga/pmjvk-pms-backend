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
                type: DataTypes.STRING(300),
                allowNull: false,
            },
            districtName: DataTypes.TEXT,
            stateId: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            districtCode: DataTypes.TEXT,
            adpCode: DataTypes.TEXT,
            stateCode: DataTypes.TEXT,
            isDeleted: DataTypes.BOOLEAN,
            distCode: DataTypes.INTEGER,
            distCodeOld: DataTypes.INTEGER,
            totalMinorityPopulation: DataTypes.FLOAT,
            totalMinorityPercentage: DataTypes.FLOAT,
            muslimsPopulation: DataTypes.FLOAT,
            christiansPopulation: DataTypes.FLOAT,
            sikhsPopulation: DataTypes.FLOAT,
            buddhistsPopulation: DataTypes.FLOAT,
            jainsPopulation: DataTypes.FLOAT,
            type: DataTypes.INTEGER,
            isADP: DataTypes.INTEGER,
            isPMDDKY: DataTypes.INTEGER,
            isCPO: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
            lat: DataTypes.DECIMAL(9, 6),
            lng: DataTypes.DECIMAL(9, 6),
            legacyId: DataTypes.INTEGER,
        },
        {
            sequelize,
            modelName: "districts",
            tableName: "districts",
        }
    );
    return districts;
};

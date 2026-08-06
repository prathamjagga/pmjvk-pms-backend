"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class refStatuses extends Model {
        static associate(models) {
            refStatuses.hasMany(models.projects, { foreignKey: "refStatusId", as: "refStatuses" });
            refStatuses.hasMany(models.motherSanction, { foreignKey: "status", as: "motherSanctions" });
            refStatuses.hasMany(models.interestRemit, { foreignKey: "status", as: "interestRemits" });
        }
    }

    refStatuses.init(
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
            },

            label: {
                type: DataTypes.STRING(50),
            },

            legacyId: {
                type: DataTypes.INTEGER,
                allowNull: false,
            },
        },
        {
            sequelize,
            modelName: "refStatuses",
            tableName: "refStatuses",
        }
    );

    return refStatuses;
};

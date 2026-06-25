"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
    class refStatuses extends Model {
        static associate(models) {
            refStatuses.hasMany(models.projects, { foreignKey: "refStatusId", as: "refStatuses" });
        }
    }

    refStatuses.init(
        {
            Id: {
                type: DataTypes.INTEGER,
                allowNull: false,
                primaryKey: true,
                field: "id",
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
                field: "id",
            },
        },
        {
            sequelize,
            modelName: "refStatuses",
            tableName: "refStatuses",
            timestamps: false,
        }
    );

    return refStatuses;
};

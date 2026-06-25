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
                field: "status_name",
            },

            label: {
                type: DataTypes.STRING(50),
                field: "status_name",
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
            tableName: "ref_status",
            timestamps: false,
        }
    );

    return refStatuses;
};

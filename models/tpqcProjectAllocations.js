"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcProjectAllocations extends Model {
        static associate(models) {
            tpqcProjectAllocations.belongsTo(
                models.users,
                {
                    foreignKey: "userId",
                    targetKey: "Id",
                    as: "user",
                }
            );

            tpqcProjectAllocations.belongsTo(
                models.projects,
                {
                    foreignKey: "projectId",
                    targetKey: "Id",
                    as: "project",
                }
            );

            tpqcProjectAllocations.belongsTo(
                models.users,
                {
                    foreignKey: "assignedBy",
                    targetKey: "Id",
                    as: "assigner",
                }
            );
        }
    }

    tpqcProjectAllocations.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                allowNull: false,
                primaryKey: true,
                defaultValue: () =>
                    utils.genrateUUI(),
            },

            userId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            projectId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            role: {
                type: DataTypes.STRING(100),
                allowNull: false,
            },

            status: {
                type: DataTypes.STRING(25),
                allowNull: false,
                defaultValue: "ASSIGNED",
            },

            isActive: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: true,
            },

            assignedBy: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },

            assignedAt: {
                type: DataTypes.DATE,
                allowNull: false,
                defaultValue: DataTypes.NOW,
            },

            remarks: {
                type: DataTypes.TEXT,
                allowNull: true,
            },
        },
        {
            sequelize,
            modelName:
                "tpqcProjectAllocations",

            tableName:
                "tpqc_project_allocations",

            timestamps: true,
        }
    );

    return tpqcProjectAllocations;
};
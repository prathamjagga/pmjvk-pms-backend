"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class cpoCnoProjectAssignments extends Model {
        static associate(models) {
            cpoCnoProjectAssignments.belongsTo(models.users, {
                foreignKey: "userId",
                as: "user",
            });
            cpoCnoProjectAssignments.belongsTo(models.users, {
                foreignKey: "assignedBy",
                as: "assigner",
            });
            cpoCnoProjectAssignments.belongsTo(models.projects, {
                foreignKey: "projectId",
                as: "project",
            });
            cpoCnoProjectAssignments.hasOne(models.cpoCnoInspections, {
                foreignKey: "assignmentId",
                as: "inspection",
            });
        }
    }

    cpoCnoProjectAssignments.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
            },
            userId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            projectId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            assignedBy: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },
            status: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: "ASSIGNED",
            },
            isActive: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: true,
            },
            assignedAt: {
                type: DataTypes.DATE,
                allowNull: false,
                defaultValue: DataTypes.NOW,
            },
            remarks: DataTypes.TEXT,
        },
        {
            sequelize,
            modelName: "cpoCnoProjectAssignments",
            tableName: "cpo_cno_project_assignments",
            timestamps: true,
        }
    );

    return cpoCnoProjectAssignments;
};

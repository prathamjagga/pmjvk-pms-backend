"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class cpoCnoInspections extends Model {
        static associate(models) {
            cpoCnoInspections.belongsTo(models.cpoCnoProjectAssignments, {
                foreignKey: "assignmentId",
                as: "assignment",
            });
            cpoCnoInspections.belongsTo(models.users, {
                foreignKey: "userId",
                as: "inspector",
            });
            cpoCnoInspections.belongsTo(models.projects, {
                foreignKey: "projectId",
                as: "project",
            });
            cpoCnoInspections.hasMany(models.cpoCnoInspectionPhotos, {
                foreignKey: "inspectionId",
                as: "photos",
            });
        }
    }

    cpoCnoInspections.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
            },
            assignmentId: {
                type: DataTypes.STRING(15),
                allowNull: false,
                unique: true,
            },
            userId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            projectId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            answers: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: {},
            },
            questionnaireSnapshot: {
                type: DataTypes.JSONB,
                allowNull: true,
            },
            status: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: "DRAFT",
            },
            submittedAt: DataTypes.DATE,
        },
        {
            sequelize,
            modelName: "cpoCnoInspections",
            tableName: "cpo_cno_inspections",
            timestamps: true,
        }
    );

    return cpoCnoInspections;
};

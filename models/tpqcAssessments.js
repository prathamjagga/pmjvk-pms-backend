"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcAssessments extends Model {
        static associate(models) {
            tpqcAssessments.belongsTo(models.projects, {
                foreignKey: "projectId",
                as: "project",
            });

            tpqcAssessments.belongsTo(models.projectUnitDetails, {
                foreignKey: "unitId",
                as: "unit",
            });

            tpqcAssessments.belongsTo(models.tpqcQuestionnaires, {
                foreignKey: "questionnaireId",
                as: "questionnaire",
            });

            tpqcAssessments.belongsTo(models.users, {
                foreignKey: "userId",
                as: "user",
            });

            tpqcAssessments.hasMany(models.tpqcAssessmentResponses, {
                foreignKey: "assessmentId",
                as: "responses",
            });
        }
    }

    tpqcAssessments.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            projectId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            unitId: {
                type: DataTypes.STRING(15),
                allowNull: true,
            },

            questionnaireId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            userId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            role: {
                type: DataTypes.STRING(30),
                allowNull: false,
            },

            assessmentDate: {
                type: DataTypes.DATEONLY,
                allowNull: false,
            },

            status: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: "DRAFT",
            },

            submittedAt: DataTypes.DATE,

            clientReferenceId: DataTypes.STRING,

            lastSyncedAt: DataTypes.DATE,
        },
        {
            sequelize,
            modelName: "tpqcAssessments",
            tableName: "tpqc_assessments",
            timestamps: true,
        }
    );

    return tpqcAssessments;
};
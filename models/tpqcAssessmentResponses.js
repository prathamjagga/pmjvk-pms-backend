"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcAssessmentResponses extends Model {
        static associate(models) {
            tpqcAssessmentResponses.belongsTo(models.tpqcAssessments, {
                foreignKey: "assessmentId",
                as: "assessment",
            });

            tpqcAssessmentResponses.belongsTo(models.tpqcQuestions, {
                foreignKey: "questionId",
                as: "question",
            });

            tpqcAssessmentResponses.belongsTo(models.projects, {
                foreignKey: "projectId",
                as: "project",
            });

            tpqcAssessmentResponses.belongsTo(models.tpqcQuestionOptions, {
                foreignKey: "selectedOptionId",
                as: "selectedOption",
            });
        }
    }

    tpqcAssessmentResponses.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            assessmentId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            questionId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            projectId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            responseText: DataTypes.TEXT,

            responseInteger: DataTypes.INTEGER,

            responseBoolean: DataTypes.BOOLEAN,

            selectedOptionId: DataTypes.STRING(15),

            noReason: DataTypes.TEXT,

            proof: DataTypes.JSONB,
        },
        {
            sequelize,
            modelName: "tpqcAssessmentResponses",
            tableName: "tpqc_assessment_responses",
            timestamps: true,
        }
    );

    return tpqcAssessmentResponses;
};
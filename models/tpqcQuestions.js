"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcQuestions extends Model {
        static associate(models) {
            tpqcQuestions.belongsTo(models.tpqcMainHeadings, {
                foreignKey: "headingId",
                as: "heading",
            });

            tpqcQuestions.hasMany(
                models.tpqcQuestionOptions,
                {
                    foreignKey: "questionId",
                    as: "options",
                }
            );

            tpqcQuestions.hasMany(
                models.tpqcAssessmentResponses,
                {
                    foreignKey: "questionId",
                    as: "responses",
                }
            );
        }
    }

    tpqcQuestions.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            headingId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            questionText: {
                type: DataTypes.TEXT,
                allowNull: false,
            },

            questionType: {
                type: DataTypes.STRING(20),
                allowNull: false,
                validate: {
                    isIn: [
                        ["TEXT", "INTEGER", "YES_NO", "DROPDOWN", "DATE", "IMAGE"],
                    ],
                },
            },

            isMandatory: {
                type: DataTypes.BOOLEAN,
                defaultValue: false,
            },

            applicableRole: {
                type: DataTypes.STRING(20),
                defaultValue: "ALL",
                validate: {
                    isIn: [[
                        "FO",
                        "TPQA",
                        "STATE",
                        "DISTRICT",
                        "IA",
                        "ALL",
                    ]],
                },
            },

            displayOrder: {
                type: DataTypes.INTEGER,
                defaultValue: 1,
            },

            status: {
                type: DataTypes.STRING(20),
                defaultValue: "ACTIVE",
            },

            isActive: {
                type: DataTypes.BOOLEAN,
                defaultValue: true,
            },

            visibleWhen: {
                type: DataTypes.JSONB,
                allowNull: true,
            },
        },
        {
            sequelize,
            modelName: "tpqcQuestions",
            tableName: "tpqc_questions",
            timestamps: true,
        }
    );

    return tpqcQuestions;
};
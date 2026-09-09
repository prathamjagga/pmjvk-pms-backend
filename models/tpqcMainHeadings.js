"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcMainHeadings extends Model {
        static associate(models) {
            tpqcMainHeadings.belongsTo(
                models.tpqcQuestionnaires,
                {
                    foreignKey: "questionnaireId",
                    as: "questionnaire",
                }
            );

            tpqcMainHeadings.hasMany(models.tpqcQuestions, {
                foreignKey: "headingId",
                as: "questions",
            });
        }
    }

    tpqcMainHeadings.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            questionnaireId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            headingName: {
                type: DataTypes.STRING(255),
                allowNull: false,
            },
            headingType: {
                type: DataTypes.STRING(30),
                allowNull: false,
            },

            displayOrder: {
                type: DataTypes.INTEGER,
                defaultValue: 1,
            },

            isActive: {
                type: DataTypes.BOOLEAN,
                defaultValue: true,
            },
        },
        {
            sequelize,
            modelName: "tpqcMainHeadings",
            tableName: "tpqc_main_headings",
            timestamps: true,
        }
    );

    return tpqcMainHeadings;
};
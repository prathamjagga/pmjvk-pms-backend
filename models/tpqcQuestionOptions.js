"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcQuestionOptions extends Model {
        static associate(models) {
            tpqcQuestionOptions.belongsTo(
                models.tpqcQuestions,
                {
                    foreignKey: "questionId",
                    as: "question",
                }
            );
        }
    }

    tpqcQuestionOptions.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            questionId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            optionValue: {
                type: DataTypes.STRING(255),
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
            modelName: "tpqcQuestionOptions",
            tableName: "tpqc_question_options",
            timestamps: true,
        }
    );

    return tpqcQuestionOptions;
};
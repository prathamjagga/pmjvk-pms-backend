"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcQuestionnaires extends Model {
        static associate(models) {
            tpqcQuestionnaires.belongsTo(models.sectors, {
                foreignKey: "sectorId",
                as: "sector",
            });

            tpqcQuestionnaires.belongsTo(models.projectTypes, {
                foreignKey: "projectTypeId",
                as: "projectType",
            });

            tpqcQuestionnaires.belongsTo(models.projectSubTypes, {
                foreignKey: "archetypeId",
                as: "archetype",
            });

            tpqcQuestionnaires.belongsTo(models.users, {
                foreignKey: "createdBy",
                as: "creator",
            });

            tpqcQuestionnaires.hasMany(
                models.tpqcMainHeadings,
                {
                    foreignKey: "questionnaireId",
                    as: "headings",
                }
            );

            tpqcQuestionnaires.hasMany(
                models.tpqcAssessments,
                {
                    foreignKey: "questionnaireId",
                    as: "assessments",
                }
            );
        }
    }

    tpqcQuestionnaires.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
            },

            questionnaireName: {
                type: DataTypes.STRING(255),
                allowNull: false,
            },

            sectorId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            archetypeId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            projectTypeId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            unitCost: DataTypes.DECIMAL(20, 4),

            version: {
                type: DataTypes.INTEGER,
                defaultValue: 1,
            },

            status: {
                type: DataTypes.STRING(20),
                defaultValue: "DRAFT",
            },

            createdBy: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },

            publishedAt: DataTypes.DATE,
        },
        {
            sequelize,
            modelName: "tpqcQuestionnaires",
            tableName: "tpqc_questionnaires",
            timestamps: true,
        }
    );

    return tpqcQuestionnaires;
};
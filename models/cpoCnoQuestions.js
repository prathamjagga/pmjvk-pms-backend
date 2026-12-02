"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class cpoCnoQuestions extends Model {
        static associate(models) {
            cpoCnoQuestions.belongsTo(models.users, {
                foreignKey: "createdBy",
                as: "creator",
            });
            cpoCnoQuestions.belongsTo(models.users, {
                foreignKey: "updatedBy",
                as: "updater",
            });
        }
    }

    cpoCnoQuestions.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
            },
            questionKey: {
                type: DataTypes.STRING(100),
                allowNull: false,
                unique: true,
            },
            section: {
                type: DataTypes.STRING(50),
                allowNull: false,
            },
            sectionLabel: {
                type: DataTypes.STRING(100),
                allowNull: false,
            },
            questionText: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            inputType: {
                type: DataTypes.STRING(20),
                allowNull: false,
            },
            options: {
                type: DataTypes.JSONB,
                allowNull: false,
                defaultValue: [],
            },
            isRequired: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            },
            visibleWhen: {
                type: DataTypes.JSONB,
                allowNull: true,
            },
            sectionOrder: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 1,
            },
            displayOrder: {
                type: DataTypes.INTEGER,
                allowNull: false,
                defaultValue: 1,
            },
            isActive: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: true,
            },
            createdBy: DataTypes.STRING(15),
            updatedBy: DataTypes.STRING(15),
        },
        {
            sequelize,
            modelName: "cpoCnoQuestions",
            tableName: "cpo_cno_questions",
            timestamps: true,
        }
    );

    return cpoCnoQuestions;
};

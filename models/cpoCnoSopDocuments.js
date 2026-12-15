"use strict";

const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
    class cpoCnoSopDocuments extends Model {}

    cpoCnoSopDocuments.init(
        {
            sopKey: {
                type: DataTypes.STRING(50),
                allowNull: false,
                primaryKey: true,
            },
            filePath: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            uploadedBy: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
        },
        {
            sequelize,
            modelName: "cpoCnoSopDocuments",
            tableName: "cpo_cno_sop_documents",
            timestamps: true,
        }
    );

    return cpoCnoSopDocuments;
};

"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class cpoCnoInspectionPhotos extends Model {
        static associate(models) {
            cpoCnoInspectionPhotos.belongsTo(models.cpoCnoInspections, {
                foreignKey: "inspectionId",
                as: "inspection",
            });
            cpoCnoInspectionPhotos.belongsTo(models.users, {
                foreignKey: "uploadedBy",
                as: "uploader",
            });
        }
    }

    cpoCnoInspectionPhotos.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                allowNull: false,
                defaultValue: () => utils.genrateUUI(),
            },
            inspectionId: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
            photoType: {
                type: DataTypes.STRING(30),
                allowNull: false,
            },
            questionKey: {
                type: DataTypes.STRING(100),
                allowNull: true,
            },
            mediaType: {
                type: DataTypes.STRING(10),
                allowNull: false,
                defaultValue: "PHOTO",
            },
            filePath: {
                type: DataTypes.TEXT,
                allowNull: false,
            },
            originalName: DataTypes.TEXT,
            mimeType: DataTypes.STRING(100),
            latitude: DataTypes.DECIMAL(10, 7),
            longitude: DataTypes.DECIMAL(10, 7),
            capturedAt: DataTypes.DATE,
            uploadedBy: {
                type: DataTypes.STRING(15),
                allowNull: false,
            },
        },
        {
            sequelize,
            modelName: "cpoCnoInspectionPhotos",
            tableName: "cpo_cno_inspection_photos",
            timestamps: true,
        }
    );

    return cpoCnoInspectionPhotos;
};

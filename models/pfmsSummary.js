"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class pfmsSummary extends Model {
        static associate(models) {
            pfmsSummary.belongsTo(models.users, {
                foreignKey: "uploadedBy",
                as: "uploader",
            });
            pfmsSummary.hasMany(models.pfmsData, {
                foreignKey: "payment_file_name",
                sourceKey: "payment_file_name",
                as: "pfmsData",
                constraints: false,
            });
        }
    }

    pfmsSummary.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            s_no: DataTypes.STRING,
            payment_file_name: { type: DataTypes.STRING, unique: true },
            bill_date_pfms: DataTypes.DATEONLY,
            SanctionStatusText: DataTypes.STRING,
            SanctionStatus: DataTypes.STRING,
            CenterShareAmount: DataTypes.DECIMAL(20, 4),
            StateShareAmount: DataTypes.DECIMAL(20, 4),
            TotalGrossAmt: DataTypes.DECIMAL(20, 4),
            TotalNetAmt1: DataTypes.DECIMAL(20, 4),
            no_of_txn: DataTypes.INTEGER,
            remark: DataTypes.STRING,
            status: DataTypes.STRING,
            uploadedBy: DataTypes.STRING(15)
        },
        {
            sequelize,
            modelName: "pfmsSummary",
            tableName: "pfmsSummary",
            timestamps: true,
        }
    );
    return pfmsSummary;
};

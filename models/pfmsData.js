"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class pfmsData extends Model {
        static associate(models) {
            pfmsData.belongsTo(models.users, {
                foreignKey: "uploadedBy",
                as: "uploader",
            });
            pfmsData.belongsTo(models.projects, {
                foreignKey: "projectId",
                targetKey: "projectUniqueId",
                as: "project",
            });
            pfmsData.belongsTo(models.states, {
                foreignKey: "stateId",
                as: "state",
            });
            pfmsData.belongsTo(models.pfmsSummary, {
                foreignKey: "payment_file_name",
                targetKey: "payment_file_name",
                as: "summaryFile",
                constraints: false,
            });
            pfmsData.hasMany(models.pfmsFinancialDetails, {
                foreignKey: "rowId",
                as: "financialDetails",
            });
        }
    }

    pfmsData.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                defaultValue: () => utils.genrateUUI(),
                primaryKey: true,
                allowNull: false,
            },
            stateName: DataTypes.STRING,
            districtName: DataTypes.STRING,
            unique_txn_id: { type: DataTypes.STRING, unique: true },
            beneficiary_name: DataTypes.STRING,
            account_no: DataTypes.STRING,
            ifsc_code: DataTypes.STRING,
            payment_file_name: DataTypes.STRING,
            bill_date_pfms: DataTypes.DATEONLY,
            gross_amount: DataTypes.DECIMAL(20, 4),
            net_amount: DataTypes.DECIMAL(20, 4),
            topup: DataTypes.DECIMAL(20, 4),
            uploadedBy: DataTypes.STRING(15),
            projectId: DataTypes.STRING(30),
            stateId: DataTypes.STRING(15),
            billStatus: DataTypes.STRING(50),
            remarks: DataTypes.TEXT
        },
        {
            sequelize,
            modelName: "pfmsData",
            tableName: "pfmsData",
            timestamps: true,
        }
    );
    return pfmsData;
};

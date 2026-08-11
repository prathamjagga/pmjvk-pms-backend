"use strict";
const { Model } = require("sequelize");

/**
 * Read-only mirror of fms-ms's `pmjvkfms.fmsSparshBill` table — same physical
 * Postgres database, different schema/service. Used only to fold approved
 * SPARSH bills' central share into a project's totalCentralUcReceived; PMS
 * never writes to this table (fms-ms owns it), so only the columns needed
 * for that read are declared here.
 */
module.exports = (sequelize, DataTypes) => {
    class fmsSparshBill extends Model {}

    fmsSparshBill.init(
        {
            id: {
                type: DataTypes.INTEGER,
                primaryKey: true,
                autoIncrement: true,
                allowNull: false
            },
            projectId: DataTypes.STRING(50),
            centerShareBill: DataTypes.DECIMAL(15, 2),
            stateShareBill: DataTypes.DECIMAL(15, 2),
            status: DataTypes.SMALLINT,
            billStatus: DataTypes.STRING(50)
        },
        {
            sequelize,
            modelName: "fmsSparshBill",
            tableName: "fmsSparshBill",
            schema: "pmjvkfms",
            timestamps: false
        }
    );

    return fmsSparshBill;
};

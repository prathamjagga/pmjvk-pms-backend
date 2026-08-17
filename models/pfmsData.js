"use strict";
const { Model } = require("sequelize");

/**
 * Legacy PFMS bill table, being phased out in favor of fms-ms's
 * pmjvkfms.fmsSparshBill (see scripts/dropFmsFromPmsDb.js). Only the columns
 * needed to fold approved bills' central/state share into a project's UC
 * total are declared here.
 */
module.exports = (sequelize, DataTypes) => {
  class pfmsData extends Model {}

  pfmsData.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        primaryKey: true,
        allowNull: false,
      },
      projectId: DataTypes.STRING(30),
      centerShareBill: { type: DataTypes.DECIMAL, field: "center_share_bill" },
      stateShareBill: { type: DataTypes.DECIMAL, field: "state_share_bill" },
      status: DataTypes.SMALLINT,
      oldApprovedStatus: { type: DataTypes.SMALLINT, field: "old_approved_status" },
      legacyId: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "pfmsData",
      tableName: "pfmsData",
      timestamps: false,
    }
  );

  return pfmsData;
};

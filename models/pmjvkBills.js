"use strict";
const { Model } = require("sequelize");

/**
 * Approved PMJVK bills — a bill-based UC-reconciliation path alongside
 * msdp_uc_certificate and fms-ms's SPARSH bills. Only the columns needed to
 * fold approved bills' central/state share into a project's UC total are
 * declared here.
 */
module.exports = (sequelize, DataTypes) => {
  class pmjvkBills extends Model {}

  pmjvkBills.init(
    {
      id: {
        type: DataTypes.STRING(15),
        primaryKey: true,
        allowNull: false,
      },
      projectId: { type: DataTypes.STRING, field: "project_id" },
      billCentralShare: { type: DataTypes.DECIMAL, field: "bill_central_share" },
      billStateShare: { type: DataTypes.DECIMAL, field: "bill_state_share" },
      status: DataTypes.STRING,
    },
    {
      sequelize,
      modelName: "pmjvkBills",
      tableName: "pmjvk_bills",
      timestamps: false,
    }
  );

  return pmjvkBills;
};

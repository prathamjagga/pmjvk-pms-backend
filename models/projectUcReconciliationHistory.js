"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class projectUcReconciliationHistory extends Model {}

  projectUcReconciliationHistory.init(
    {
      id: {
        type: DataTypes.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      project_id: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      project_unique_id: DataTypes.STRING(100),
      certificate_id: DataTypes.STRING(15),
      reconciliation_id: DataTypes.TEXT,
      previous_central_uc: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: false,
      },
      new_central_uc: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: false,
      },
      previous_state_uc: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: false,
      },
      new_state_uc: {
        type: DataTypes.DECIMAL(20, 4),
        allowNull: false,
      },
      remarks: DataTypes.TEXT,
      uc_document: DataTypes.TEXT,
      updated_by: DataTypes.TEXT,
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "projectUcReconciliationHistory",
      tableName: "project_uc_reconciliation_history",
      timestamps: false,
      indexes: [
        {
          name: "project_uc_reconciliation_history_project_created_idx",
          fields: ["project_id", "created_at"],
        },
      ],
    }
  );

  return projectUcReconciliationHistory;
};

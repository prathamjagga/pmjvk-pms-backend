"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class msdpUcCertificate extends Model {
    static associate(models) {
      msdpUcCertificate.hasMany(models.msdpSubmitedUcCertificatePostSna, {
        foreignKey: "uc_certificate_id",
        as: "submittedCertificates",
      });
    }
  }

  msdpUcCertificate.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
      project_id: DataTypes.STRING(150),
      pmjvk_uc_legacy_id: DataTypes.INTEGER,
      state_code: DataTypes.INTEGER,
      unit_cost: DataTypes.DECIMAL,
      central_share: DataTypes.DECIMAL,
      total_cost: DataTypes.DECIMAL,
      old_uc_received: DataTypes.DECIMAL,
      total_uc_received: DataTypes.DECIMAL,
      total_uc_received_state: DataTypes.DECIMAL,
      old_uc_received_state: DataTypes.DECIMAL,
      total_uc_before_reconcile: DataTypes.DECIMAL,
      total_uc_received_u: DataTypes.DECIMAL,
      total_uc_received_old: DataTypes.DECIMAL,
      total_uc_pending: DataTypes.DECIMAL,
      total_uc_pending_old: DataTypes.DECIMAL,
      uc_document: DataTypes.TEXT,
      total_expenditure: DataTypes.DECIMAL,
      total_expenditure_old: DataTypes.DECIMAL,
      remark: DataTypes.TEXT,
      remark_ministry: DataTypes.TEXT,
      created_by: DataTypes.TEXT,
      created_at: DataTypes.DATE,
      updated_by: DataTypes.TEXT,
      updated_at: DataTypes.DATE,
      deleted_at: DataTypes.DATE,
      is_deleted: DataTypes.SMALLINT,
      status: DataTypes.SMALLINT,
      reconcile_status: DataTypes.SMALLINT,
      legacyId: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "msdpUcCertificate",
      tableName: "msdp_uc_certificate",
      timestamps: false,
    }
  );

  return msdpUcCertificate;
};

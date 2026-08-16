"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class msdpSubmitedUcCertificatePostSna extends Model {
    static associate(models) {
      msdpSubmitedUcCertificatePostSna.belongsTo(models.msdpUcCertificate, {
        foreignKey: "uc_certificate_id",
        as: "ucCertificate",
      });
    }
  }

  msdpSubmitedUcCertificatePostSna.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
      uc_certificate_id: DataTypes.INTEGER,
      rand_number: DataTypes.INTEGER,
      project_id: DataTypes.STRING(255),
      pmjvk_uc_legacy_id: DataTypes.INTEGER,
      financial_year: DataTypes.STRING(255),
      new_uc_received: DataTypes.STRING(100),
      new_uc_received_old: DataTypes.STRING(100),
      amount_refund_state: DataTypes.DECIMAL,
      state_exp_from_sna: DataTypes.DECIMAL,
      state_exp_from_sna_old: DataTypes.DECIMAL,
      fund_sna_opening: DataTypes.DECIMAL,
      fund_sna_closing: DataTypes.DECIMAL,
      fund_sna_date: DataTypes.STRING(255),
      total_uc_submitted: DataTypes.DECIMAL,
      bank_ac_statement_financial_year_doc: DataTypes.TEXT,
      challan_doc_state_deposit_interest_cfi: DataTypes.TEXT,
      state_release_against_central_share_doc: DataTypes.TEXT,
      uc_document: DataTypes.TEXT,
      signed_uc_doc: DataTypes.TEXT,
      created_by: { type: DataTypes.TEXT, allowNull: false },
      created_at: DataTypes.DATE,
      updated_by: DataTypes.TEXT,
      updated_at: DataTypes.DATE,
      final_submitted_date: DataTypes.DATE,
      app_rejected_date: DataTypes.DATE,
      deleted_at: DataTypes.DATE,
      is_deleted: { type: DataTypes.SMALLINT, defaultValue: 0 },
      status: { type: DataTypes.SMALLINT, defaultValue: -1 },
      remarks: DataTypes.TEXT,
      legacyId: DataTypes.INTEGER,
    },
    {
      sequelize,
      modelName: "msdpSubmitedUcCertificatePostSna",
      tableName: "msdp_submited_uc_certificate_post_sna",
      timestamps: false,
    }
  );

  return msdpSubmitedUcCertificatePostSna;
};

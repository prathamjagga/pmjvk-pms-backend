"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class ifmsAuditLogs extends Model {
    static associate(models) {
      ifmsAuditLogs.belongsTo(models.users, {
        foreignKey: "actorId",
        as: "actor",
      });
    }
  }

  ifmsAuditLogs.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      entityType: {
        type: DataTypes.STRING(50),
        allowNull: false,
        comment: "VOUCHER | APPROVAL",
      },
      entityId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      action: {
        type: DataTypes.STRING(100),
        allowNull: false,
        comment: "VOUCHER_DRAFTED | VOUCHER_SUBMITTED | APPROVAL_APPROVED | APPROVAL_REJECTED | APPROVAL_QUERY_RAISED | QUERY_RESPONDED | VOUCHER_EDITED",
      },
      actorId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      beforeState: {
        type: DataTypes.JSON,
        allowNull: true,
      },
      afterState: {
        type: DataTypes.JSON,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "ifmsAuditLogs",
      tableName: "ifmsAuditLogs",
    }
  );

  return ifmsAuditLogs;
};

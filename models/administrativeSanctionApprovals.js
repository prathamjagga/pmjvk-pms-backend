"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class administrativeSanctionApprovals extends Model {
    static associate(models) {
      // Relation to sanctions can be added later when in use
    }
  }

  administrativeSanctionApprovals.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      approvalStatus: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      approvedBy: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      approvedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      approvalDept: {
        type: DataTypes.STRING,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "administrativeSanctionApprovals",
      tableName: "administrative_sanctions_approvals",
    }
  );

  return administrativeSanctionApprovals;
};

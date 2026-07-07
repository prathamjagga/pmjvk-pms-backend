"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class physicalProgressTill01052025 extends Model {
    static associate(models) {
      physicalProgressTill01052025.belongsTo(models.states, {
        foreignKey: "state_code",
        as: "state",
      });
      physicalProgressTill01052025.belongsTo(models.financialYears, {
        foreignKey: "year_approval",
        as: "financialYear",
      });
      physicalProgressTill01052025.belongsTo(models.users, {
        foreignKey: "new_drop_updated_by",
        as: "updater",
      });
    }
  }

  physicalProgressTill01052025.init(
    {
      id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      state_code: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      year_approval: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      units_number: DataTypes.DECIMAL(20, 4),
      centralshare: DataTypes.DECIMAL(20, 4),
      stateshare: DataTypes.DECIMAL(20, 4),
      total_cost: DataTypes.DECIMAL(20, 4),
      total_central_release: DataTypes.DECIMAL(20, 4),
      total_state_release: DataTypes.DECIMAL(20, 4),
      total_expenditure: DataTypes.DECIMAL(20, 4),
      total_unspent_balance: DataTypes.DECIMAL(20, 4),
      total_uc_pending: DataTypes.DECIMAL(20, 4),
      completed_units: DataTypes.DECIMAL(20, 4),
      droped_unit: DataTypes.DECIMAL(20, 4),
      new_drop: DataTypes.DECIMAL(20, 4),
      new_drop_updated_at: DataTypes.DATE,
      new_drop_updated_by: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      wip_units: DataTypes.DECIMAL(20, 4),
      not_started_units: DataTypes.DECIMAL(20, 4),
      functional_units: DataTypes.DECIMAL(20, 4),
      not_functional_units: DataTypes.DECIMAL(20, 4),
      total_mount_urrendered: DataTypes.DECIMAL(20, 4),
    },
    {
      sequelize,
      modelName: "physicalProgressTill01052025",
      tableName: "physical_progress_till_01052025",
      timestamps: false,
    }
  );

  return physicalProgressTill01052025;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class projectBatches extends Model {
    static associate(models) {
      projectBatches.belongsTo(models.states, {
        foreignKey: "stateId",
        as: "state",
      });
      projectBatches.hasMany(models.projects, {
        foreignKey: "batchId",
        as: "projects",
      });
    }
  }

  projectBatches.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      stateId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      financialYearStart: {
        type: DataTypes.INTEGER,
        allowNull: true,
        validate: {
          max: 9999,
        },
      },
      slug: {
        type: DataTypes.STRING(12),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "projectBatches",
      tableName: "projectBatches",
    }
  );

  return projectBatches;
};

"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
  class documents extends Model {
    static associate(models) {
      // Polymorphic: entityType + entityId reference various entities (e.g. PROJECT)
    }
  }

  documents.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => utils.genrateUUI(),
        primaryKey: true,
      },
      documentType: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      entityType: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      entityId: {
        type: DataTypes.STRING(15),
        allowNull: false,
      },
      signerName: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      signerDesignation: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "documents",
      tableName: "documents",
    }
  );

  return documents;
};

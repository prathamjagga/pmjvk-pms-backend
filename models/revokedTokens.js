"use strict";
const { Model } = require("sequelize");

// Logged-out JWTs (SHA-256 of the token) — see migration 20261016100000-create-revoked-tokens
module.exports = (sequelize, DataTypes) => {
  class revokedTokens extends Model {
    static associate() {}
  }

  revokedTokens.init(
    {
      tokenHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING(15),
        allowNull: true,
      },
      expiresAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    },
    {
      sequelize,
      modelName: "revokedTokens",
      tableName: "revokedTokens",
      timestamps: true,
      updatedAt: false,
    }
  );

  return revokedTokens;
};

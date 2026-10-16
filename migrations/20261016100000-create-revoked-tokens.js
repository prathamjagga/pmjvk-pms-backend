"use strict";

/**
 * Logged-out JWTs, keyed by SHA-256 of the token. Lets logout end only the device
 * that logged out (per-token revocation) without depending on Redis: the auth
 * middleware checks Redis when it is available and this table when it is not.
 * Rows are only needed until the token would have expired anyway (expiresAt).
 */
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    if (!tables.includes("revokedTokens")) {
      await queryInterface.createTable("revokedTokens", {
        tokenHash: {
          type: Sequelize.STRING(64),
          allowNull: false,
          primaryKey: true,
        },
        userId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        expiresAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
        },
      });
      await queryInterface.addIndex("revokedTokens", ["expiresAt"], {
        name: "revoked_tokens_expires_at",
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable("revokedTokens");
  },
};

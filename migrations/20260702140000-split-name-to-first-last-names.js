"use strict";

require("dotenv").config();
const { decryptStringWithPrivateKey } = require("../utils/crypto");

module.exports = {
  async up(queryInterface, Sequelize) {
    const [users] = await queryInterface.sequelize.query(
      `SELECT "Id", "name" FROM "users" WHERE "firstName" IS NULL AND "lastName" IS NULL AND "name" IS NOT NULL`
    );

    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;

    for (const user of users) {
      let name = user.name.trim();

      // If JWE-encrypted, decrypt it first
      if (name.startsWith("eyJ")) {
        if (privateKey) {
          try {
            name = await decryptStringWithPrivateKey(name, privateKey);
            name = name.trim();
          } catch (err) {
            console.error(`Failed to decrypt name for user ${user.Id}:`, err.message);
            continue;
          }
        } else {
          console.warn(`WARNING: JWE encrypted name found but private key is not configured for user ${user.Id}. Skipping.`);
          continue;
        }
      }

      if (!name) continue;

      let firstName = name;
      let lastName = null;

      const lastSpaceIndex = name.lastIndexOf(" ");
      if (lastSpaceIndex !== -1) {
        firstName = name.substring(0, lastSpaceIndex).trim();
        lastName = name.substring(lastSpaceIndex + 1).trim();
      }

      await queryInterface.sequelize.query(
        `UPDATE "users" SET "firstName" = :firstName, "lastName" = :lastName WHERE "Id" = :id`,
        {
          replacements: {
            firstName: firstName || null,
            lastName: lastName || null,
            id: user.Id
          }
        }
      );
    }
  },

  async down(queryInterface, Sequelize) {
    // down migration can be a no-op since it's a data backfill of null fields
  }
};

"use strict";

require("dotenv").config();
const { encryptStringWithPublicKey, decryptStringWithPrivateKey } = require("../utils/crypto");

module.exports = {
  async up(queryInterface, Sequelize) {
    const [users] = await queryInterface.sequelize.query(
      `SELECT "Id", "phoneNumber" FROM "users" WHERE "phoneNumber" IS NOT NULL`
    );

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined in environment variables");
    }

    for (const user of users) {
      const phone = user.phoneNumber;
      if (phone && !phone.startsWith("eyJ")) {
        // Encrypt the phone number
        const encrypted = await encryptStringWithPublicKey(phone.trim(), publicKey);
        await queryInterface.sequelize.query(
          `UPDATE "users" SET "phoneNumber" = :encrypted WHERE "Id" = :id`,
          {
            replacements: { encrypted, id: user.Id },
          }
        );
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const [users] = await queryInterface.sequelize.query(
      `SELECT "Id", "phoneNumber" FROM "users" WHERE "phoneNumber" IS NOT NULL`
    );

    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    if (!privateKey) {
      console.warn("WARNING: LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY is not defined in environment. Skipping phone number decryption on rollback.");
      return;
    }

    for (const user of users) {
      const phone = user.phoneNumber;
      if (phone && phone.startsWith("eyJ")) {
        try {
          const decrypted = await decryptStringWithPrivateKey(phone, privateKey);
          await queryInterface.sequelize.query(
            `UPDATE "users" SET "phoneNumber" = :decrypted WHERE "Id" = :id`,
            {
              replacements: { decrypted, id: user.Id },
            }
          );
        } catch (err) {
          console.error(`Failed to decrypt phone number for user ${user.Id}:`, err.message);
        }
      }
    }
  }
};

require("dotenv").config();

const db = require("../models");
const { decryptStringWithPrivateKey } = require("../utils/crypto");
const { normalize } = require("../utils/userSensitiveFields");

const NAME_FIELDS = ["firstName", "lastName", "name"];

const isEncryptedJwe = (value) =>
  typeof value === "string" && value.startsWith("eyJ");

const decryptIfEncrypted = async (value) => {
  if (!value || !isEncryptedJwe(value)) {
    return value;
  }

  return decryptStringWithPrivateKey(
    String(value),
    process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
  );
};

const toPlaintextValue = (field, value) => {
  if (value === null || value === undefined) {
    return null;
  }

  if (field === "name") {
    const trimmed = String(value).trim();
    return trimmed || null;
  }

  return normalize(value);
};

const run = async () => {
  try {
    const users = await db.users.findAll({
      attributes: ["Id", ...NAME_FIELDS],
    });

    let usersUpdated = 0;
    let fieldsDecrypted = 0;

    for (const user of users) {
      let changed = false;

      for (const field of NAME_FIELDS) {
        const currentValue = user[field];
        const decryptedValue = await decryptIfEncrypted(currentValue);
        const nextValue = toPlaintextValue(field, decryptedValue);

        if (nextValue !== currentValue) {
          user[field] = nextValue;
          changed = true;
          fieldsDecrypted += 1;
        }
      }

      if (changed) {
        await user.save({ fields: NAME_FIELDS });
        usersUpdated += 1;
      }
    }

    console.log(`Processed users: ${users.length}`);
    console.log(`Updated users: ${usersUpdated}`);
    console.log(`Decrypted fields: ${fieldsDecrypted}`);
  } catch (error) {
    console.error("Failed to decrypt user name fields:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();

require("dotenv").config();

const db = require("../models");
const { hashSensitiveValue, normalize } = require("../utils/userSensitiveFields");

const SENSITIVE_FIELDS = [
  "name",
  "email",
  "username",
  "phoneNumber",
  "firstName",
  "lastName",
];

const BCRYPT_HASH_REGEX = /^\$2[aby]?\$\d{2}\$.{53}$/;

const isAlreadyHashed = (value) => {
  if (!value || typeof value !== "string") return false;
  return BCRYPT_HASH_REGEX.test(value);
};

const hashIfNeeded = async (value) => {
  const normalized = normalize(value);
  if (!normalized) return null;
  if (isAlreadyHashed(normalized)) return normalized;
  return hashSensitiveValue(normalized);
};

const run = async () => {
  try {
    const users = await db.users.findAll();

    let usersUpdated = 0;
    let fieldsHashed = 0;

    for (const user of users) {
      let changed = false;

      for (const field of SENSITIVE_FIELDS) {
        const currentValue = user[field];
        const nextValue = await hashIfNeeded(currentValue);

        if (nextValue !== currentValue) {
          user[field] = nextValue;
          changed = true;
          fieldsHashed += 1;
        }
      }

      if (changed) {
        await user.save();
        usersUpdated += 1;
      }
    }

    console.log(`Processed users: ${users.length}`);
    console.log(`Updated users: ${usersUpdated}`);
    console.log(`Hashed fields: ${fieldsHashed}`);
  } catch (error) {
    console.error("Failed to hash existing user fields:", error);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
};

run();

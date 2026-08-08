require("dotenv").config();

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("../models");
const redisService = require("../utils/redisService");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

const BLOCKED_ENVS = new Set(["production", "prod"]);

const findUserByDecryptedUsername = async (username) => {
  const users = await db.users.findAll({
    where: { isActive: true },
    include: [
      { model: db.roles, as: "role", attributes: ["Id", "name"] },
      { model: db.states, as: "state" },
      { model: db.districts, as: "district" },
      { model: db.blocks, as: "block" },
    ],
  });

  for (const user of users) {
    const encryptedUsername = user.username;
    if (!encryptedUsername) continue;

    let decryptedUsername = null;
    if (typeof encryptedUsername === "string" && encryptedUsername.startsWith("eyJ")) {
      try {
        decryptedUsername = await decryptStringWithPrivateKey(
          encryptedUsername,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch {
        continue;
      }
    } else {
      decryptedUsername = encryptedUsername;
    }

    if (decryptedUsername === username) {
      return user;
    }
  }

  return null;
};

const decryptFieldIfNeeded = async (value) => {
  if (!value || typeof value !== "string" || !value.startsWith("eyJ")) {
    return value ?? null;
  }

  return decryptStringWithPrivateKey(
    value,
    process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
  );
};

const run = async () => {
  const username = process.argv[2]?.trim();

  if (!username) {
    console.error("Usage: node scripts/devLoginToken.js <username>");
    process.exit(1);
  }

  if (BLOCKED_ENVS.has((process.env.NODE_ENV || "").toLowerCase())) {
    console.error("Refusing to run in production. Set NODE_ENV to local/development.");
    process.exit(1);
  }

  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET is not configured.");
    process.exit(1);
  }

  const user = await findUserByDecryptedUsername(username);

  if (!user) {
    console.error(`No active user found for username: ${username}`);
    process.exit(1);
  }

  const phoneNumber = await decryptFieldIfNeeded(user.phoneNumber);
  if (!phoneNumber) {
    console.error("User has no phone number on record.");
    process.exit(1);
  }

  const token = jwt.sign(
    { userId: user.Id, phoneNumber },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );

  // Mirror loginController.seedActivityKey so authMiddleware inactivity check passes.
  try {
    await redisService.initRedis();
    const inactivityTtl =
      parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const seeded = await redisService.set(
      `session:activity:${tokenHash}`,
      1,
      inactivityTtl
    );
    if (!seeded) {
      console.error(
        "Warning: Redis unavailable — token will fail auth inactivity check until Redis is up and key is seeded."
      );
    }
  } catch (error) {
    console.error(
      "Warning: could not seed Redis session activity key:",
      error.message
    );
  }

  const roleName = user.role?.name || null;

  console.log(token);
  console.error("");
  console.error(`userId: ${user.Id}`);
  console.error(`username: ${username}`);
  console.error(`role: ${roleName || "unknown"}`);
  console.error(`expiresIn: ${process.env.JWT_EXPIRES_IN || "7d"}`);
  console.error("");
  console.error("Authorization header:");
  console.error(`Bearer ${token}`);

  await db.sequelize.close();
};

run().catch(async (error) => {
  console.error(error);
  try {
    await db.sequelize.close();
  } catch {
    // ignore close errors
  }
  process.exit(1);
});

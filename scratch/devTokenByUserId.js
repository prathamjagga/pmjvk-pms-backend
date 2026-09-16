require("dotenv").config();

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("../models");
const redisService = require("../utils/redisService");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

const run = async () => {
  const userId = process.argv[2];
  if (!userId) {
    console.error("Usage: node scripts/devTokenByUserId.js <userId>");
    process.exit(1);
  }
  if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET missing");
    process.exit(1);
  }

  const user = await db.users.findByPk(userId, {
    attributes: ["Id", "phoneNumber", "tokenVersion"],
  });
  if (!user) {
    console.error("User not found");
    process.exit(1);
  }

  let phoneNumber = user.phoneNumber;
  if (typeof phoneNumber === "string" && phoneNumber.startsWith("eyJ")) {
    phoneNumber = await decryptStringWithPrivateKey(
      phoneNumber,
      process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
    );
  }

  const token = jwt.sign(
    {
      userId: user.Id,
      phoneNumber,
      tokenVersion: user.tokenVersion ?? 1,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );

  // Best-effort activity seed; do not hang if Redis is slow/down.
  const seedPromise = (async () => {
    try {
      await Promise.race([
        redisService.initRedis(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("redis init timeout")), 3000)
        ),
      ]);
      const inactivityTtl =
        parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await redisService.set(`session:activity:${tokenHash}`, 1, inactivityTtl);
    } catch (e) {
      console.error("Redis seed skipped:", e.message);
    }
  })();
  await Promise.race([
    seedPromise,
    new Promise((resolve) => setTimeout(resolve, 3500)),
  ]);

  process.stdout.write(token);
  await db.sequelize.close();
  process.exit(0);
};

run().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});

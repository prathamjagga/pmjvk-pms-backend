require("dotenv").config();
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const db = require("../models");
const redisService = require("../utils/redisService");

const username = process.argv[2] || "pmjvk_ministry";

(async () => {
  const user = await db.users.findOne({
    where: { username, isActive: true },
    include: [{ model: db.roles, as: "role", attributes: ["Id", "name"] }],
  });
  if (!user) {
    console.error("user not found", username);
    process.exit(1);
  }
  const token = jwt.sign(
    { userId: user.Id, phoneNumber: user.phoneNumber || "0000000000" },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
  try {
    await redisService.initRedis();
    const inactivityTtl = parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await redisService.set(`session:activity:${tokenHash}`, 1, inactivityTtl);
  } catch (e) {
    console.error("redis warn", e.message);
  }
  console.log(token);
  console.error("role", user.role?.name, "id", user.Id);
  await db.sequelize.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

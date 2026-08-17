require("dotenv").config();
const redisService = require("../utils/redisService");

(async () => {
  await redisService.initRedis();
  await redisService.delPattern("pms:dashboard:*");
  await redisService.delPattern("pms:project:*");
  console.log("flushed dashboard and project cache");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

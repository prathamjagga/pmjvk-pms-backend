const redisService = require('../utils/redisService');

async function run() {
  await redisService.initRedis();
  if (redisService.isConnected()) {
    console.log('Clearing all dashboard keys...');
    await redisService.delPattern('*');
    console.log('Cache cleared!');
  } else {
    console.log('Redis is not connected, cache cannot be cleared.');
  }
  process.exit(0);
}

run().catch(console.error);

const { createClient } = require("redis");

let redisClient = null;
let isRedisConnected = false;

const initRedis = async () => {
  if (process.env.REDIS_ENABLED === "false") {
    console.log("Redis is disabled via environment variables.");
    return null;
  }

  const host = process.env.REDIS_HOST || "127.0.0.1";
  const port = process.env.REDIS_PORT || 6379;
  const password = process.env.REDIS_PASSWORD || "";

  const url = password 
    ? `redis://:${password}@${host}:${port}`
    : `redis://${host}:${port}`;

  redisClient = createClient({
    url,
    // Keep the connection alive: idle connections were being closed ("Socket closed
    // unexpectedly"), dropping the cache and session checks until it reconnected.
    pingInterval: 30000,
    socket: {
      reconnectStrategy: (retries) => {
        // Retry indefinitely with exponential backoff, capped at 5 seconds.
        // Never give up — a transient Redis blip must not permanently lock
        // everyone out (isTokenBlacklisted fails-closed when disconnected).
        return Math.min(retries * 500, 5000);
      }
    }
  });

  redisClient.on("error", (err) => {
    console.warn("Redis client error:", err.message);
    isRedisConnected = false;
  });

  redisClient.on("ready", () => {
    console.log("Redis connected and ready");
    isRedisConnected = true;
  });

  redisClient.on("end", () => {
    console.warn("Redis connection ended");
    isRedisConnected = false;
  });

  try {
    await redisClient.connect();
  } catch (err) {
    console.warn("Could not establish a connection with Redis:", err.message);
    isRedisConnected = false;
  }

  return redisClient;
};

const get = async (key) => {
  if (!isRedisConnected || !redisClient) return null;
  try {
    const val = await redisClient.get(key);
    return val ? JSON.parse(val) : null;
  } catch (err) {
    console.error(`Redis GET error for key ${key}:`, err.message);
    return null;
  }
};

const set = async (key, value, ttlSeconds = 300) => {
  if (!isRedisConnected || !redisClient) return false;
  try {
    const valStr = JSON.stringify(value);
    if (ttlSeconds) {
      await redisClient.setEx(key, ttlSeconds, valStr);
    } else {
      await redisClient.set(key, valStr);
    }
    return true;
  } catch (err) {
    console.error(`Redis SET error for key ${key}:`, err.message);
    return false;
  }
};

const del = async (key) => {
  if (!isRedisConnected || !redisClient) return false;
  try {
    await redisClient.del(key);
    return true;
  } catch (err) {
    console.error(`Redis DEL error for key ${key}:`, err.message);
    return false;
  }
};

const delPattern = async (pattern) => {
  if (!isRedisConnected || !redisClient) return false;
  try {
    const keysToDelete = [];
    for await (const keys of redisClient.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      keysToDelete.push(...keys);
    }
    if (keysToDelete.length > 0) {
      await redisClient.del(keysToDelete);
    }
    return true;
  } catch (err) {
    console.error(`Redis DEL pattern error for pattern ${pattern}:`, err.message);
    return false;
  }
};

// Atomically increment a counter; set expiry only on first increment
const incrWithExpiry = async (key, ttlSeconds) => {
  if (!isRedisConnected || !redisClient) return null;
  try {
    const count = await redisClient.incr(key);
    // Set the TTL on first hit, and repair it if a previous EXPIRE was lost —
    // a counter without TTL would block the IP/phone permanently.
    if (count === 1 || (await redisClient.ttl(key)) === -1) {
      await redisClient.expire(key, ttlSeconds);
    }
    return count;
  } catch (err) {
    console.error(`Redis INCR error for key ${key}:`, err.message);
    return null;
  }
};

module.exports = {
  initRedis,
  get,
  set,
  del,
  delPattern,
  incrWithExpiry,
  isConnected: () => isRedisConnected,
};

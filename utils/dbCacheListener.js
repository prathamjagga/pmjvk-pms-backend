const path = require("path");
const { Client } = require("pg");
const { scheduleCacheInvalidation } = require("./cacheInvalidation");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

let listenerClient = null;

function getDbConfig() {
  return {
    host: process.env.DBHOST || "127.0.0.1",
    port: Number(process.env.DBPORT || 5432),
    database: process.env.DBNAME,
    user: process.env.DBUSERNAME,
    password: process.env.DBPASSWORD,
  };
}

async function startDbCacheListener() {
  if (process.env.CACHE_DB_LISTENER_ENABLED === "false") {
    return null;
  }

  if (!process.env.DBNAME || !process.env.DBUSERNAME) {
    console.warn("DB cache listener skipped: database credentials not configured");
    return null;
  }

  const client = new Client(getDbConfig());

  client.on("error", (err) => {
    console.warn("DB cache listener connection error:", err.message);
  });

  client.on("notification", () => {
    scheduleCacheInvalidation();
  });

  try {
    await client.connect();
    await client.query("LISTEN pms_cache_invalidate");
    listenerClient = client;
    console.log("DB cache invalidation listener started");
    return client;
  } catch (err) {
    console.warn("DB cache listener failed to start:", err.message);
    try {
      await client.end();
    } catch (_endErr) {
      // ignore cleanup errors
    }
    return null;
  }
}

module.exports = {
  startDbCacheListener,
};

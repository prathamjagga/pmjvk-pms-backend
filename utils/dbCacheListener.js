const path = require("path");
const { Client } = require("pg");
const { scheduleCacheInvalidation } = require("./cacheInvalidation");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const RECONNECT_DELAY_MS = 5000;

let listenerClient = null;
let reconnectTimer = null;
let hasConnected = false;

function getDbConfig() {
  return {
    host: process.env.DBHOST || "127.0.0.1",
    port: Number(process.env.DBPORT || 5432),
    database: process.env.DBNAME,
    user: process.env.DBUSERNAME,
    password: process.env.DBPASSWORD,
    keepAlive: true,
  };
}

// The LISTEN connection sits idle between notifications, so the network can drop it like
// any idle pool connection. Without a reconnect, cache invalidation silently stopped.
function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectListener();
  }, RECONNECT_DELAY_MS);
}

async function connectListener() {
  const client = new Client(getDbConfig());
  let lost = false;
  const onLost = (reason) => {
    if (lost) return;
    lost = true;
    console.warn("DB cache listener connection lost:", reason);
    if (listenerClient === client) listenerClient = null;
    client.end().catch(() => {});
    scheduleReconnect();
  };

  client.on("error", (err) => onLost(err.message));
  client.on("end", () => onLost("connection ended"));
  client.on("notification", () => {
    scheduleCacheInvalidation();
  });

  try {
    await client.connect();
    await client.query("LISTEN pms_cache_invalidate");
    listenerClient = client;
    console.log("DB cache invalidation listener started");
    // Changes made while disconnected were never notified.
    if (hasConnected) scheduleCacheInvalidation();
    hasConnected = true;
    return client;
  } catch (err) {
    onLost(`failed to start: ${err.message}`);
    return null;
  }
}

async function startDbCacheListener() {
  if (process.env.CACHE_DB_LISTENER_ENABLED === "false") {
    return null;
  }

  if (!process.env.DBNAME || !process.env.DBUSERNAME) {
    console.warn("DB cache listener skipped: database credentials not configured");
    return null;
  }

  return connectListener();
}

module.exports = {
  startDbCacheListener,
};

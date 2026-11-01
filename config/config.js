let path = require("path");
const fs = require("fs");
let fixture = path.join(__dirname, "../.env");
let dotenv = require("dotenv").config({ path: fixture });
let config = dotenv.parsed;
const isQueryLoggingDisabled = process.env.ENABLE_QUERY_LOGGING !== "true";

const envInt = (name, fallback, minValue = 1) => {
  const value = parseInt(process.env[name] ?? config?.[name], 10);
  return Number.isFinite(value) && value >= minValue ? value : fallback;
};

// Connection pool, overridable per deployment. Keep DB_POOL_MAX × backend replicas
// below the database's max_connections.
// min defaults to 0: idle eviction never goes below min, so "min" connections sat idle
// for hours until the network/pooler between us and Postgres silently dropped them; the
// next query on one hung, then failed with "Connection terminated unexpectedly" (slow
// captcha / login). With 0, a connection idle for `idle` ms is closed and reopened on demand.
const pool = {
  max: envInt("DB_POOL_MAX", 15),
  min: envInt("DB_POOL_MIN", 0, 0),
  acquire: envInt("DB_POOL_ACQUIRE_MS", 60000),
  idle: 10000,
  evict: 1000,
};

// A query that hits a connection dropped underneath us is retried once on a fresh
// connection (Sequelize re-acquires per attempt; never inside a transaction's connection).
const retry = {
  max: 2,
  match: [
    /Connection terminated unexpectedly/,
    /Connection terminated/,
    /ECONNRESET/,
    /EPIPE/,
    /ETIMEDOUT/,
    /SequelizeConnectionError/,
  ],
};

// Server-side limits so one slow query or forgotten transaction can't hold a pool
// connection indefinitely (that exhausted the pool: SequelizeConnectionAcquireTimeoutError).
// Set with SET after connecting, not as startup parameters in dialectOptions: the
// production connection pooler rejects those ("unsupported startup parameter:
// statement_timeout") and every connection fails.
const statementTimeoutMs = envInt("DB_STATEMENT_TIMEOUT_MS", 180000);
const idleInTxTimeoutMs = envInt("DB_IDLE_IN_TX_TIMEOUT_MS", 60000);
const hooks = {
  afterConnect: async (connection) => {
    try {
      await connection.query(
        `SET statement_timeout = ${statementTimeoutMs}; SET idle_in_transaction_session_timeout = ${idleInTxTimeoutMs}`
      );
    } catch (err) {
      // Never block the connection over these limits.
      console.warn("Could not set DB session timeouts:", err.message);
    }
  },
};

module.exports = {
  local: {
    username: process.env.DBUSERNAME
      ? process.env.DBUSERNAME
      : config?.DBUSERNAME,
    password: process.env.DBPASSWORD
      ? process.env.DBPASSWORD
      : config?.DBPASSWORD,
    database: process.env.DBNAME ? process.env.DBNAME : config?.DBNAME,
    host: process.env.DBHOST ? process.env.DBHOST : config?.DBHOST,
    port: process.env.DBPORT ? process.env.DBPORT : config?.DBPORT,
    dialect: process.env.DBDIALECT ? process.env.DBDIALECT : config?.DBDIALECT,
    logging: isQueryLoggingDisabled ? false : console.log,
    timezone: "+05:30",
    dialectOptions: {
      keepAlive: true,
      timezone: "+05:30",
    },
    pool,
    hooks,
    retry,
  },
  development: {
    username: process.env.DBUSERNAME
      ? process.env.DBUSERNAME
      : config?.DBUSERNAME,
    password: process.env.DBPASSWORD
      ? process.env.DBPASSWORD
      : config?.DBPASSWORD,
    database: process.env.DBNAME ? process.env.DBNAME : config?.DBNAME,
    host: process.env.DBHOST ? process.env.DBHOST : config?.DBHOST,
    port: process.env.DBPORT ? process.env.DBPORT : config?.DBPORT,
    dialect: process.env.DBDIALECT ? process.env.DBDIALECT : config?.DBDIALECT,
    logging: isQueryLoggingDisabled ? false : console.log,
    ssl: true,
    timezone: "+05:30",
    dialectOptions: {
      keepAlive: true,
      bigNumberStrings: true,
      timezone: "+05:30",
    },
    pool,
    hooks,
    retry,
  },
  qa: {
    username: process.env.DBUSERNAME
      ? process.env.DBUSERNAME
      : config?.DBUSERNAME,
    password: process.env.DBPASSWORD
      ? process.env.DBPASSWORD
      : config?.DBPASSWORD,
    database: process.env.DBNAME ? process.env.DBNAME : config?.DBNAME,
    host: process.env.DBHOST ? process.env.DBHOST : config?.DBHOST,
    port: process.env.DBPORT ? process.env.DBPORT : config?.DBPORT,
    dialect: process.env.DBDIALECT ? process.env.DBDIALECT : config?.DBDIALECT,
    logging: isQueryLoggingDisabled ? false : console.log,
    ssl: true,
    timezone: "+05:30",
    dialectOptions: {
      keepAlive: true,
      bigNumberStrings: true,
      timezone: "+05:30",
    },
    pool,
    hooks,
    retry,
  },
  production: {
    username: process.env.DBUSERNAME
      ? process.env.DBUSERNAME
      : config?.DBUSERNAME,
    password: process.env.DBPASSWORD
      ? process.env.DBPASSWORD
      : config?.DBPASSWORD,
    database: process.env.DBNAME ? process.env.DBNAME : config?.DBNAME,
    host: process.env.DBHOST ? process.env.DBHOST : config?.DBHOST,
    port: process.env.DBPORT ? process.env.DBPORT : config?.DBPORT,
    dialect: process.env.DBDIALECT ? process.env.DBDIALECT : config?.DBDIALECT,
    logging: isQueryLoggingDisabled ? false : console.log,
    ssl: true,
    dialectOptions: {
      keepAlive: true,
      bigNumberStrings: true,
    },
    pool,
    hooks,
    retry,
  },
};

let path = require("path");
const fs = require("fs");
let fixture = path.join(__dirname, "../.env");
let dotenv = require("dotenv").config({ path: fixture });
let config = dotenv.parsed;
const isQueryLoggingDisabled = process.env.DISABLE_QUERY_LOGGING === "true";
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
      timezone: "+05:30",
    },
    pool: {
      max: 15,
      min: 0,
      acquire: 60000,
      idle: 10000,
      evict: 1000,
    },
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
      bigNumberStrings: true,
      timezone: "+05:30",
    },
    pool: {
      max: 15,
      min: 0,
      acquire: 60000,
      idle: 10000,
      evict: 1000,
    },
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
      bigNumberStrings: true,
      timezone: "+05:30",
    },
    pool: {
      max: 15,
      min: 0,
      acquire: 60000,
      idle: 10000,
      evict: 1000,
    },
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
      bigNumberStrings: true,
    },
    pool: {
      max: 15,
      min: 0,
      acquire: 60000,
      idle: 10000,
      evict: 1000,
    },
  },
};

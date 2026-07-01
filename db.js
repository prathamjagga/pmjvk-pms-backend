require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
    host: process.env.DBHOST || process.env.DB_HOST || "localhost",
    port: Number(process.env.DBPORT || process.env.DB_PORT || 5432),
    user: process.env.DBUSERNAME || process.env.DB_USER || "postgres",
    password: process.env.DBPASSWORD || process.env.DB_PASSWORD || "",
    database: process.env.DBNAME || process.env.DB_NAME || "pmjvk",
    max: 10,
});

module.exports = { pool };

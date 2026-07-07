require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
    host: process.env.DBHOST || process.env.DB_HOST || "localhost",
    port: Number(process.env.DBPORT || process.env.DB_PORT || 5432),
    user: process.env.DBUSERNAME || process.env.DB_USER || "postgres",
    password: process.env.DBPASSWORD || process.env.DB_PASSWORD || "",
    database: process.env.DBNAME || process.env.DB_NAME || "pmjvk",
});

async function main() {
    try {
        const res = await pool.query('SELECT "Id", "name", "email", "phoneNumber", "username" FROM "users" LIMIT 10');
        console.log("Users in DB:", res.rows);
    } catch (err) {
        console.error("Error inspecting users:", err);
    } finally {
        await pool.end();
    }
}

main();

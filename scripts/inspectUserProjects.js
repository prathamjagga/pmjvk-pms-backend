#!/usr/bin/env node
require('dotenv').config();
const { pool } = require('../db');

async function findUserIdByEmail(client, email) {
    const res = await client.query(`SELECT "Id" FROM "users" WHERE LOWER(TRIM("email")) = LOWER(TRIM($1)) LIMIT 1`, [email]);
    return res.rows.length ? res.rows[0].Id : null;
}

async function inspect(client, userId, limit = 200) {
    const res = await client.query(`
    SELECT up."Id" as upId, up."projectId", pud."unitCode", up."createdAt", up."isActive"
    FROM "userProjects" up
    LEFT JOIN "projectUnitDetails" pud ON pud."Id" = up."projectId"
    WHERE up."userId" = $1
    ORDER BY up."createdAt" ASC
    LIMIT $2
  `, [userId, limit]);

    return res.rows;
}

async function main() {
    const argv = require('minimist')(process.argv.slice(2));
    const email = argv.email || argv.e;
    if (!email) {
        console.error('Usage: node inspectUserProjects.js --email user@example.com');
        process.exit(1);
    }

    const client = await pool.connect();
    try {
        const userId = await findUserIdByEmail(client, email);
        if (!userId) {
            console.error('User not found for', email);
            process.exit(2);
        }

        const rows = await inspect(client, userId, 1000);
        console.log('Found', rows.length, 'userProjects rows for userId', userId);
        if (rows.length > 0) console.table(rows.slice(0, 200));
    } catch (err) {
        console.error(err.message || err);
        process.exit(3);
    } finally {
        client.release();
        process.exit(0);
    }
}

main();

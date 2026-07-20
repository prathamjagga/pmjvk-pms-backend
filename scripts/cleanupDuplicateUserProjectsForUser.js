#!/usr/bin/env node
require('dotenv').config();
const { pool } = require('../db');
const fs = require('fs');

async function findUserIdByEmailOrPhone(client, email, phone) {
    if (email) {
        const res = await client.query(`SELECT "Id" FROM "users" WHERE LOWER(TRIM("email")) = LOWER(TRIM($1)) LIMIT 1`, [email]);
        if (res.rows.length) return res.rows[0].Id;
    }

    if (phone) {
        // try raw phone
        const res = await client.query(`SELECT "Id" FROM "users" WHERE TRIM("phoneNumber") = $1 LIMIT 1`, [phone]);
        if (res.rows.length) return res.rows[0].Id;

        // try email-like fallback: maybe phone stored in email or encrypted form - not attempting decryption here
    }

    return null;
}

async function countUserProjects(client, userId) {
    const res = await client.query(`SELECT COUNT(*)::int AS cnt FROM "userProjects" WHERE "userId" = $1`, [userId]);
    return res.rows[0].cnt;
}

async function cleanupDuplicatesForUser(client, userId) {
    const beforeRes = await client.query(`
    SELECT "projectId", array_agg("Id" ORDER BY "createdAt" ASC, "Id" ASC) AS ids, count(*) AS cnt
    FROM "userProjects"
    WHERE "userId" = $1
    GROUP BY "projectId"
    HAVING COUNT(*) > 1
  `, [userId]);

    if (beforeRes.rows.length === 0) {
        console.log('No duplicate assignments found for userId', userId);
        return { removed: 0 };
    }

    const idsToDelete = [];
    for (const row of beforeRes.rows) {
        const ids = row.ids;
        if (Array.isArray(ids) && ids.length > 1) {
            idsToDelete.push(...ids.slice(1));
        }
    }

    if (idsToDelete.length === 0) return { removed: 0 };

    const CHUNK = 200;
    let removed = 0;
    for (let i = 0; i < idsToDelete.length; i += CHUNK) {
        const chunk = idsToDelete.slice(i, i + CHUNK);
        const placeholders = chunk.map((_, idx) => `$${idx + 1}`).join(',');
        const query = `DELETE FROM "userProjects" WHERE "Id" IN (${placeholders})`;
        const res = await client.query(query, chunk);
        removed += res.rowCount || 0;
    }

    return { removed };
}

async function cleanupDuplicatesAll(client) {
    const res = await client.query(`
    WITH duplicates AS (
      SELECT "userId", "projectId", array_agg("Id" ORDER BY "createdAt" ASC, "Id" ASC) AS ids
      FROM "userProjects"
      GROUP BY "userId", "projectId"
      HAVING COUNT(*) > 1
    ),
    to_delete AS (
      SELECT unnest(ids[2:]) AS id
      FROM duplicates
    )
    DELETE FROM "userProjects"
    WHERE "Id" IN (SELECT id FROM to_delete)
    RETURNING "Id";
  `);

    return { removed: res.rowCount || 0 };
}

async function main() {
    const argv = require('minimist')(process.argv.slice(2));
    const email = argv.email || argv.e || null;
    const phone = argv.phone || argv.p || null;
    const runAll = argv.all || argv.a || false;

    if (!runAll && !email && !phone) {
        console.error('Usage: node cleanupDuplicateUserProjectsForUser.js --all OR --email user@example.com OR --phone 9876543210');
        process.exit(1);
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        let result;
        if (runAll) {
            console.log('Running duplicate cleanup for all users...');
            result = await cleanupDuplicatesAll(client);
            console.log('Removed duplicate rows across all users:', result.removed);
        } else {
            const userId = await findUserIdByEmailOrPhone(client, email, phone);
            if (!userId) {
                console.error('User not found for', email || phone);
                process.exit(2);
            }

            const beforeCount = await countUserProjects(client, userId);
            console.log('Before userProjects count:', beforeCount);

            result = await cleanupDuplicatesForUser(client, userId);
            const afterCount = await countUserProjects(client, userId);
            console.log('Removed duplicate rows:', result.removed);
            console.log('After userProjects count:', afterCount);
        }

        await client.query('COMMIT');
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch (e) { }
        console.error('Error:', err.message || err);
        process.exit(3);
    } finally {
        client.release();
        process.exit(0);
    }
}

main();

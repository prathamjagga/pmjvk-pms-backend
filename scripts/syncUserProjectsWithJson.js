#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../db');
const { genrateUUI } = require('../utils/generateUniqueId');

const USERS_FILE = path.join(__dirname, '../users.json');

function readUsersJson() {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
}

async function findUserByEmail(client, email) {
    const res = await client.query(`SELECT "Id" FROM "users" WHERE LOWER(TRIM("email")) = LOWER(TRIM($1)) LIMIT 1`, [email]);
    return res.rows.length ? res.rows[0].Id : null;
}

async function getProjectIdByUnitCode(client, unitCode) {
    const res = await client.query(`SELECT "Id" FROM "projectUnitDetails" WHERE LOWER(TRIM("unitCode")) = LOWER(TRIM($1)) LIMIT 1`, [unitCode]);
    return res.rows.length ? res.rows[0].Id : null;
}

async function getCurrentAssignments(client, userId) {
    const res = await client.query(`SELECT "Id", "projectId" FROM "userProjects" WHERE "userId" = $1`, [userId]);
    return res.rows;
}

async function syncUser(client, email) {
    const usersJson = readUsersJson();
    const userObj = usersJson.find(u => u.Email && String(u.Email).trim().toLowerCase() === String(email).trim().toLowerCase());
    if (!userObj) throw new Error('User not found in users.json for email ' + email);

    const desiredUnitCodes = new Set();
    if (Array.isArray(userObj.JurisdictionMapping)) {
        for (const p of userObj.JurisdictionMapping) {
            const unitCode = p.ProjectName || p.projectName || p.unitCode || null;
            if (unitCode) desiredUnitCodes.add(unitCode.trim());
        }
    }

    const desiredProjectIds = new Set();
    for (const uc of desiredUnitCodes) {
        const pid = await getProjectIdByUnitCode(client, uc);
        if (pid) desiredProjectIds.add(pid);
    }

    const userId = await findUserByEmail(client, email);
    if (!userId) throw new Error('User not found in DB for email ' + email);

    const current = await getCurrentAssignments(client, userId);
    const currentProjectIds = new Set(current.map(r => r.projectId));

    // If the JSON provides no desired projects for this user, preserve existing assignments.
    if (desiredProjectIds.size === 0) {
        console.log(`No projects found in JSON for ${email}; preserving existing assignments (${current.length})`);
        return { userId, toDeleteIds: [], toAddProjectIds: [] };
    }

    const toDeleteIds = current.filter(r => !desiredProjectIds.has(r.projectId)).map(r => r.Id);
    const toAddProjectIds = Array.from(desiredProjectIds).filter(pid => !currentProjectIds.has(pid));

    return { userId, toDeleteIds, toAddProjectIds };
}

async function applySync(client, email) {
    const { userId, toDeleteIds, toAddProjectIds } = await syncUser(client, email);
    console.log('UserId:', userId);
    console.log('To delete count:', toDeleteIds.length);
    console.log('To add count:', toAddProjectIds.length);

    let deleted = 0;
    let added = 0;

    if (toDeleteIds.length > 0) {
        const placeholders = toDeleteIds.map((_, i) => `$${i + 1}`).join(',');
        const res = await client.query(`DELETE FROM "userProjects" WHERE "Id" IN (${placeholders})`, toDeleteIds);
        deleted = res.rowCount || 0;
    }

    for (const pid of toAddProjectIds) {
        const res = await client.query(
            `INSERT INTO "userProjects" ("Id","userId","projectId","status","createdAt","updatedAt","isActive","isManu") VALUES ($1,$2,$3,$4,now(),now(),$5,$6)`,
            [genrateUUI(), userId, pid, 'Assigned', true, 1]
        );
        added += res.rowCount || 0;
    }

    return { deleted, added };
}

async function main() {
    const argv = require('minimist')(process.argv.slice(2));
    const email = argv.email || argv.e;
    if (!email) {
        console.error('Usage: node syncUserProjectsWithJson.js --email user@example.com');
        process.exit(1);
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await applySync(client, email);
        await client.query('COMMIT');
        console.log('Sync result:', result);
    } catch (err) {
        try { await client.query('ROLLBACK'); } catch (e) { }
        console.error('Error:', err.message || err);
        process.exit(2);
    } finally {
        client.release();
        process.exit(0);
    }
}

main();

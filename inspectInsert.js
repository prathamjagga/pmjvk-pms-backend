require('dotenv').config();
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { Pool } = require('pg');

const pool = new Pool({
    host: process.env.DBHOST || process.env.DB_HOST || 'localhost',
    port: Number(process.env.DBPORT || process.env.DB_PORT || 5432),
    user: process.env.DBUSERNAME || process.env.DB_USER || 'postgres',
    password: process.env.DBPASSWORD || process.env.DB_PASSWORD || '',
    database: process.env.DBNAME || process.env.DB_NAME || 'pmjvk',
});

function truncate(value, maxLength) {
    if (value == null) return null;
    return String(value).slice(0, maxLength);
}

(async () => {
    const users = JSON.parse(fs.readFileSync(path.join(__dirname, 'users.json'), 'utf8'));
    const user = users[0];
    const id = truncate(uuidv4().replace(/-/g, ''), 15);
    const password = user.Mobile ? user.Mobile.slice(-4) : '1234';
    const passwordHash = await bcrypt.hash(password, 10);
    const roleId = '0123456789012345';

    const query = `INSERT INTO "users" (
      "Id", "phoneNumber", "name", "isActive", "createdAt", "updatedAt",
      "profilePath", "username", "roleId", "email", "passwordHash", "firstName",
      "lastName", "stateId", "districtId", "blockId", "legacyId", "alternateEmailId",
      "designation", "nodelOfficerName", "gender", "userType", "userRights",
      "status", "central", "lastLogin", "token", "passUpdatedCount",
      "numLoginFailDateTime", "isFirst"
    ) VALUES (
      $1,$2,$3,$4,now(),now(),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28
    )`;

    const params = [
        id,
        user.Mobile || null,
        user.Name || null,
        true,
        null,
        user.Email || null,
        roleId,
        user.Email || null,
        passwordHash,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        user.Designation || null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
    ];

    console.log('params lengths:', params.map((p) => (typeof p === 'string' ? `${p.slice(0, 50)} (${p.length})` : p)));
    try {
        await pool.query(query, params);
        console.log('insert ok');
    } catch (err) {
        console.error('error', err);
    } finally {
        await pool.end();
    }
})();

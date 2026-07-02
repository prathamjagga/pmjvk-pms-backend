require("dotenv").config();
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { pool } = require("./db");
const { encryptStringWithPublicKey, decryptStringWithPrivateKey } = require("./utils/crypto");

let decryptedPhoneMap = new Map();

async function initDecryptedPhoneMap(client) {
    const result = await client.query('SELECT "Id", "phoneNumber" FROM "users" WHERE "phoneNumber" IS NOT NULL');
    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    if (!privateKey) {
        console.warn("WARNING: LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY not found. Existing user checks by phone number might not match.");
        return;
    }
    for (const row of result.rows) {
        const phone = row.phoneNumber;
        if (phone) {
            if (phone.startsWith("eyJ")) {
                try {
                    const decrypted = await decryptStringWithPrivateKey(phone, privateKey);
                    decryptedPhoneMap.set(decrypted.trim(), row.Id);
                } catch (err) {
                    // Ignore decryption failures
                }
            } else {
                decryptedPhoneMap.set(phone.trim(), row.Id);
            }
        }
    }
}

const USERS_FILE = path.join(__dirname, "users.json");
const PASSWORD_SALT_ROUNDS = 10;

async function findScalar(client, query, params = []) {
    const result = await client.query(query, params);
    return result.rows[0] ? result.rows[0].id : null;
}

async function getProjectId(client, projectName) {
    const query = `SELECT "Id" AS id FROM "projects" WHERE "projectUniqueId" = $1 OR "projectName" = $1 LIMIT 1`;
    return findScalar(client, query, [projectName]);
}

async function getStateId(client, stateName) {
    const query = `SELECT "Id" AS id FROM "states" WHERE LOWER("name") = LOWER($1) LIMIT 1`;
    return findScalar(client, query, [stateName]);
}

async function getDistrictId(client, districtName, stateId) {
    if (!districtName) return null;
    const query = `SELECT "Id" AS id FROM "districts" WHERE LOWER("name") = LOWER($1) ${stateId ? "AND \"stateId\" = $2" : ""} LIMIT 1`;
    const params = stateId ? [districtName, stateId] : [districtName];
    return findScalar(client, query, params);
}

async function getBlockId(client, blockName, districtId) {
    if (!blockName) return null;
    const query = `SELECT "Id" AS id FROM "blocks" WHERE LOWER("name") = LOWER($1) ${districtId ? "AND \"districtId\" = $2" : ""} LIMIT 1`;
    const params = districtId ? [blockName, districtId] : [blockName];
    return findScalar(client, query, params);
}

async function getRoleId(client, roleLabel) {
    if (!roleLabel) return null;
    const query = `SELECT "Id" AS id FROM "roles" WHERE LOWER("label") = LOWER($1) OR LOWER("name") = LOWER($1) LIMIT 1`;
    return findScalar(client, query, [roleLabel]);
}

function truncate(value, maxLength) {
    if (value == null) return null;
    return String(value).slice(0, maxLength);
}

async function findExistingUserId(client, user) {
    if (user.Email) {
        const result = await client.query(
            `SELECT "Id" AS id FROM "users" WHERE LOWER("email") = LOWER($1) LIMIT 1`,
            [user.Email]
        );
        if (result.rows[0]) return result.rows[0].id;
    }
    if (user.Mobile) {
        const normalized = String(user.Mobile).trim();
        if (decryptedPhoneMap.has(normalized)) {
            return decryptedPhoneMap.get(normalized);
        }
    }
    return null;
}

async function insertUser(client, user) {
    const id = truncate(uuidv4().replace(/-/g, ""), 15);
    const password = user.Mobile ? user.Mobile.slice(-4) : "1234";
    const passwordHash = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
        throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined in environment variables");
    }

    const normalizedMobile = user.Mobile ? String(user.Mobile).trim() : null;
    const encryptedPhone = normalizedMobile
        ? await encryptStringWithPublicKey(normalizedMobile, publicKey)
        : null;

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
        encryptedPhone,
        user.Name || null,
        true,
        null,
        user.Email || user.Mobile || null,
        truncate(user.roleId, 15),
        user.Email || null,
        passwordHash,
        null,
        null,
        truncate(user.stateId, 15),
        truncate(user.districtId, 15),
        truncate(user.blockId, 15),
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

    try {
        await client.query(query, params);
        return id;
    } catch (err) {
        console.error("insertUser failed for user:", user.Name);
        console.error("DB error:", err.message || err);
        console.error("Param lengths:", params.map((p) => (typeof p === "string" ? `${p.slice(0, 50)} (${p.length})` : p)));
        throw err;
    }
}

async function insertUserProject(client, userId, projectId) {
    const query = `INSERT INTO "userProjects" (
      "Id", "userId", "projectId", "status", "createdAt", "updatedAt", "remarks", "isActive"
    ) VALUES ($1,$2,$3,$4,now(),now(),$5,$6)`;
    const id = truncate(uuidv4().replace(/-/g, ""), 15);
    await client.query(query, [id, truncate(userId, 15), truncate(projectId, 15), null, null, true]);
}

async function main() {
    console.log("Connecting Database...");

    const fileContent = fs.readFileSync(USERS_FILE, "utf8");
    const users = JSON.parse(fileContent);
    console.log(`Reading ${users.length} users from users.json...`);

    const initClient = await pool.connect();
    try {
        await initDecryptedPhoneMap(initClient);
    } finally {
        initClient.release();
    }

    let inserted = 0;
    let failed = 0;

    for (let index = 0; index < users.length; index++) {
        const user = users[index];
        const client = await pool.connect();
        console.log(`Processing User ${index + 1} (${user.Name})...`);

        try {
            await client.query("BEGIN");

            const stateId = user.State ? await getStateId(client, user.State) : null;
            const districtId = user.District ? await getDistrictId(client, user.District, stateId) : null;
            const blockId = user.Block ? await getBlockId(client, user.Block, districtId) : null;
            const roleId = await getRoleId(client, user.Designation || "Field Officer");

            user.stateId = stateId;
            user.districtId = districtId;
            user.blockId = blockId;
            user.roleId = roleId;

            let userId = await findExistingUserId(client, user);
            if (userId) {
                console.log(`Existing user found, reusing Id=${userId}`);
            } else {
                userId = await insertUser(client, user);
                if (user.Mobile) {
                    decryptedPhoneMap.set(String(user.Mobile).trim(), userId);
                }
            }

            let projectCount = 0;
            if (Array.isArray(user.JurisdictionMapping)) {
                for (const projectRef of user.JurisdictionMapping) {
                    const projectId = await getProjectId(client, projectRef.ProjectName);
                    if (projectId) {
                        await insertUserProject(client, userId, projectId);
                        projectCount++;
                    }
                }
            }

            await client.query("COMMIT");
            inserted += 1;
            console.log(`User Inserted (${projectCount} projects assigned)`);
        } catch (error) {
            failed += 1;
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(`Rollback failed for user ${index + 1}:`, rollbackError.message || rollbackError);
            }
            console.error(`User ${index + 1} failed:`, error.message || error);
        } finally {
            client.release();
        }
    }

    console.log("Migration Completed");
    console.log(`Total Users : ${users.length}`);
    console.log(`Inserted : ${inserted}`);
    console.log(`Failed : ${failed}`);
}

main().catch((error) => {
    console.error("Migration script failed:", error.message || error);
    process.exit(1);
});

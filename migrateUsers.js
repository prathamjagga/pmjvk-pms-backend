require("dotenv").config();
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { pool } = require("./db");
const { encryptStringWithPublicKey, decryptStringWithPrivateKey } = require("./utils/crypto");
const { normalizeName } = require("./utils/normalize");

// Logging setup
const LOG_DIR = path.join(__dirname, "migration_logs");
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
const SKIPPED_LOG = path.join(LOG_DIR, "skipped.log");
const SUCCESS_LOG = path.join(LOG_DIR, "success.log");
const FAILED_LOG = path.join(LOG_DIR, "failed.log");

function writeLog(filePath, content) {
    try {
        fs.appendFileSync(filePath, content + "\n");
    } catch (err) {
        console.error("Failed to write log:", err.message || err);
    }
}

let decryptedPhoneMap = new Map();
const stateCache = new Map();
const districtCache = new Map();
const blockCache = new Map();
const roleCache = new Map();
const projectUnitCache = new Map();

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

async function getProjectUnitId(client, unitCode) {

    if (!unitCode) return null;
    const key = String(unitCode).trim().toLowerCase();
    if (projectUnitCache.has(key)) {
        return projectUnitCache.get(key);
    }

    const result = await client.query(
        `
        SELECT "Id" AS id
        FROM "projectUnitDetails"
        WHERE LOWER(TRIM("unitCode")) = LOWER(TRIM($1))
        LIMIT 1
        `,
        [unitCode]
    );

    const projectId = result.rows.length ? result.rows[0].id : null;
    projectUnitCache.set(key, projectId);
    return projectId;
}

async function getStateId(client, stateName) {

    if (!stateName) return null;
    const normalized = normalizeName(stateName);
    if (stateCache.has(normalized)) {
        return stateCache.get(normalized);
    }

    const result = await client.query(
        `
        SELECT "Id" AS id
        FROM "states"
        WHERE
            LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
            LIKE '%' || $1 || '%'
        LIMIT 1
        `,
        [normalized]
    );

    const stateIdResult = result.rows.length ? result.rows[0].id : null;
    stateCache.set(normalized, stateIdResult);
    return stateIdResult;
}

async function getDistrictId(client, districtName, stateId) {

    if (!districtName) return null;

    const normalized = normalizeName(districtName);
    const key = `${stateId || 'null'}|${normalized}`;
    if (districtCache.has(key)) {
        return districtCache.get(key);
    }

    const result = await client.query(
        `
        SELECT "Id" AS id
        FROM "districts"
        WHERE
            LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
            LIKE '%' || $1 || '%'
            ${stateId ? 'AND "stateId" = $2' : ''}
        LIMIT 1
        `,
        stateId ? [normalized, stateId] : [normalized]
    );

    const districtIdResult = result.rows.length ? result.rows[0].id : null;
    districtCache.set(key, districtIdResult);
    return districtIdResult;
}

async function getBlockId(client, blockName, districtId) {

    if (!blockName) return null;

    const normalized = normalizeName(blockName);
    const key = `${districtId || 'null'}|${normalized}`;
    if (blockCache.has(key)) {
        return blockCache.get(key);
    }

    const result = await client.query(
        `
        SELECT "Id" AS id
        FROM "blocks"
        WHERE
            LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
            LIKE '%' || $1 || '%'
            ${districtId ? 'AND "districtId" = $2' : ''}
        LIMIT 1
        `,
        districtId ? [normalized, districtId] : [normalized]
    );

    const blockIdResult = result.rows.length ? result.rows[0].id : null;
    blockCache.set(key, blockIdResult);
    return blockIdResult;
}

async function getRoleId(client, roleLabel) {
    if (!roleLabel) return null;
    const normalized = String(roleLabel).trim().toLowerCase();
    if (roleCache.has(normalized)) {
        return roleCache.get(normalized);
    }

    const query = `SELECT "Id" AS id FROM "roles" WHERE LOWER("label") = LOWER($1) OR LOWER("name") = LOWER($1) LIMIT 1`;
    const roleId = await findScalar(client, query, [roleLabel]);
    roleCache.set(normalized, roleId);
    return roleId;
}

function truncate(value, maxLength) {
    if (value == null) return null;
    return String(value).slice(0, maxLength);
}

async function findExistingUserId(client, user) {
    if (user.Email) {
        const result = await client.query(
            `SELECT "Id" AS id
         FROM "users"
         WHERE LOWER(TRIM("email")) = LOWER(TRIM($1))
         LIMIT 1`,
            [user.Email]
        );

        if (result.rows.length) {
            return result.rows[0].id;
        }
    }
    if (user.Mobile) {
        const normalized = String(user.Mobile).trim();
        if (decryptedPhoneMap.has(normalized)) {
            return decryptedPhoneMap.get(normalized);
        }
    }
    return null;
}

async function getExistingUserProjectIds(client, userId) {
    const result = await client.query(
        `SELECT "projectId" FROM "userProjects" WHERE "userId" = $1`,
        [truncate(userId, 15)]
    );
    return new Set(result.rows.map((row) => row.projectId));
}

async function insertUser(client, user) {

    const id = truncate(uuidv4().replace(/-/g, ""), 15);

    const mobile = user.Mobile ? user.Mobile.trim() : "";

    const password =
        mobile.length >= 4
            ? mobile.slice(-4)
            : "1234";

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

async function cleanupDuplicateUserProjects(client) {
    await client.query(`
        WITH duplicates AS (
            SELECT
                "userId",
                "projectId",
                array_agg("Id" ORDER BY "createdAt" ASC, "Id" ASC) AS ids,
                COUNT(*) AS count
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
    `);
}

async function ensureUserProjectUniqueIndex(client) {
    await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS userprojects_userid_projectid_unique
        ON "userProjects"("userId", "projectId");
    `);
}

async function insertUserProject(client, userId, projectId) {
    const query = `
    INSERT INTO "userProjects" (
        "Id",
        "userId",
        "projectId",
        "status",
        "createdAt",
        "updatedAt",
        "remarks",
        "isActive",
        "isManu"
    )
    SELECT $1, $2, $3, $4, now(), now(), $5, $6, $7
    WHERE NOT EXISTS (
        SELECT 1
        FROM "userProjects"
        WHERE "userId" = $2 AND "projectId" = $3
    )
    `;

    const result = await client.query(query, [
        truncate(uuidv4().replace(/-/g, ""), 15),
        truncate(userId, 15),
        truncate(projectId, 15),
        "Assigned",
        null,
        true,
        1,
    ]);

    return result.rowCount === 1;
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

    const client = await pool.connect();

    try {
        await cleanupDuplicateUserProjects(client);
        await ensureUserProjectUniqueIndex(client);

        for (let index = 0; index < users.length; index++) {

            const user = users[index];

            console.log(
                `Processing User ${index + 1} (${user.Name})...`
            );

            try {
                const userId = await findExistingUserId(client, user);
                const existingProjectIds = userId
                    ? await getExistingUserProjectIds(client, userId)
                    : new Set();

                const targetProjectIds = [];
                const seenProjectIds = new Set();

                if (Array.isArray(user.JurisdictionMapping)) {
                    for (const project of user.JurisdictionMapping) {
                        const unitCode =
                            project.ProjectName ||
                            project.projectName ||
                            project.unitCode ||
                            null;

                        if (!unitCode) {
                            continue;
                        }

                        const projectId = await getProjectUnitId(
                            client,
                            unitCode.trim()
                        );

                        if (!projectId) {
                            const skipMsg = `
========================================
PROJECT NOT FOUND
User        : ${user.Name}
Email       : ${user.Email}
ProjectCode : ${unitCode}
Reason      : unitCode not found in projectUnitDetails
========================================
`;
                            console.log(skipMsg);
                            writeLog(SKIPPED_LOG, skipMsg);
                            continue;
                        }

                        if (seenProjectIds.has(projectId)) {
                            const duplicateMsg = `
========================================
DUPLICATE PROJECT
User        : ${user.Name}
Email       : ${user.Email}
ProjectId   : ${projectId}
Reason      : Duplicate project in JSON
========================================
`;
                            console.log(duplicateMsg);
                            writeLog(SKIPPED_LOG, duplicateMsg);
                            continue;
                        }

                        seenProjectIds.add(projectId);
                        targetProjectIds.push(projectId);
                    }
                }

                const pendingProjectIds = targetProjectIds.filter(
                    (projectId) => !existingProjectIds.has(projectId)
                );

                if (userId && pendingProjectIds.length === 0) {
                    const skipUserMsg = `
========================================
SKIPPED USER
Name        : ${user.Name}
Email       : ${user.Email}
Mobile      : ${user.Mobile}
Reason      : Existing user with no new projects or updates
========================================
`;
                    console.log(skipUserMsg);
                    writeLog(SKIPPED_LOG, skipUserMsg);
                    continue;
                }

                await client.query("BEGIN");

                let activeUserId = userId;

                if (!activeUserId) {
                    const stateId = user.State
                        ? await getStateId(client, user.State)
                        : null;

                    if (user.State && !stateId) {
                        throw new Error(`State not found : ${user.State}`);
                    }

                    const districtId = user.District
                        ? await getDistrictId(client, user.District, stateId)
                        : null;

                    if (user.District && !districtId) {
                        throw new Error(`District not found : ${user.District}`);
                    }

                    const blockId = user.Block
                        ? await getBlockId(client, user.Block, districtId)
                        : null;

                    if (user.Block && !blockId) {
                        throw new Error(`Block not found : ${user.Block}`);
                    }

                    const roleId = await getRoleId(
                        client,
                        user.Designation || "Field Officer"
                    );

                    if (!roleId) {
                        throw new Error(
                            `Role not found : ${user.Designation}`
                        );
                    }

                    user.stateId = stateId;
                    user.districtId = districtId;
                    user.blockId = blockId;
                    user.roleId = roleId;

                    activeUserId = await insertUser(client, user);
                    if (user.Mobile) {
                        decryptedPhoneMap.set(String(user.Mobile).trim(), activeUserId);
                    }
                }

                let projectCount = 0;
                const insertedProjects = new Set(existingProjectIds);

                for (const projectId of pendingProjectIds) {
                    if (insertedProjects.has(projectId)) {
                        const duplicateMsg = `
========================================
DUPLICATE PROJECT
User        : ${user.Name}
Email       : ${user.Email}
ProjectId   : ${projectId}
Reason      : Duplicate project already assigned
========================================
`;
                        console.log(duplicateMsg);
                        writeLog(SKIPPED_LOG, duplicateMsg);
                        continue;
                    }

                    const insertedRow = await insertUserProject(
                        client,
                        activeUserId,
                        projectId
                    );

                    if (insertedRow) {
                        insertedProjects.add(projectId);
                        projectCount++;
                    } else {
                        const duplicateMsg = `
========================================
DUPLICATE PROJECT
User        : ${user.Name}
Email       : ${user.Email}
ProjectId   : ${projectId}
Reason      : Duplicate project already exists in userProjects
========================================
`;
                        console.log(duplicateMsg);
                        writeLog(SKIPPED_LOG, duplicateMsg);
                    }
                }

                console.log(
                    `Assigned ${projectCount} project(s)`
                );
                if (projectCount === 0) {

                    const zeroProjectMsg = `
========================================
NO PROJECT ASSIGNED
Name        : ${user.Name}
Email       : ${user.Email}
Mobile      : ${user.Mobile}
Reason      : No valid ProjectCode matched
========================================
`;

                    writeLog(SKIPPED_LOG, zeroProjectMsg);
                }
                const finalCheck = await client.query(`
    SELECT
        COUNT(*) AS cnt
    FROM "userProjects"
    WHERE "userId" = $1
`, [activeUserId]);

                console.log(
                    `Final Count for ${user.Name}:`,
                    finalCheck.rows[0].cnt
                );
                await client.query("COMMIT");

                inserted++;

                const successMsg = `
========================================
SUCCESS
Name        : ${user.Name}
Mobile      : ${user.Mobile}
Email       : ${user.Email}
UserId      : ${activeUserId}
Projects     : ${projectCount}
========================================
`;

                console.log(successMsg);

                writeLog(SUCCESS_LOG, successMsg);

            } catch (error) {

                failed++;

                try {

                    await client.query("ROLLBACK");

                } catch (rollbackError) {

                    console.error(
                        "Rollback Failed :",
                        rollbackError.message
                    );

                }

                const failedMsg = `
========================================
FAILED USER
Index       : ${index + 1}
Name        : ${user.Name}
Mobile      : ${user.Mobile}
Email       : ${user.Email}
State       : ${user.State}
District    : ${user.District}
Block       : ${user.Block}
Designation : ${user.Designation}
Projects     : ${Array.isArray(user.JurisdictionMapping)
                        ? user.JurisdictionMapping.length
                        : 0
                    }
Reason      : ${error.message}
Stack       : ${error.stack}
========================================
`;

                console.error(failedMsg);

                writeLog(FAILED_LOG, failedMsg);

            }

        }

    } finally {

        client.release();

    }

    // for (let index = 0; index < users.length; index++) {
    //     const user = users[index];
    //     const client = await pool.connect();
    //     console.log(`Processing User ${index + 1} (${user.Name})...`);

    //     try {
    //         await client.query("BEGIN");

    //         const stateId = user.State ? await getStateId(client, user.State) : null;

    //         if (user.State && !stateId) {
    //             throw new Error(`State not found : ${user.State}`);
    //         }

    //         const districtId = user.District
    //             ? await getDistrictId(client, user.District, stateId)
    //             : null;

    //         if (user.District && !districtId) {
    //             throw new Error(`District not found : ${user.District}`);
    //         }

    //         const blockId = user.Block
    //             ? await getBlockId(client, user.Block, districtId)
    //             : null;

    //         if (user.Block && !blockId) {
    //             throw new Error(`Block not found : ${user.Block}`);
    //         }
    //         const roleId = await getRoleId(client, user.Designation || "Field Officer");
    //         if (!roleId) {
    //             throw new Error(`Role not found : ${user.Designation}`);
    //         }

    //         user.stateId = stateId;
    //         user.districtId = districtId;
    //         user.blockId = blockId;
    //         user.roleId = roleId;

    //         let userId = await findExistingUserId(client, user);

    //         if (userId) {
    //             console.log(`Existing user found, reusing Id=${userId}`);
    //         } else {
    //             userId = await insertUser(client, user);
    //         }

    //         console.log("================================");
    //         console.log("Name   :", user.Name);
    //         console.log("Email  :", user.Email);
    //         console.log("UserId :", userId);
    //         console.log("================================");

    //         await clearUserProjects(client, userId);
    //         const insertedProjects = new Set();
    //         let projectCount = 0;

    //         // console.log("==================================");
    //         // console.log("User:", user.Name);
    //         // console.log("JurisdictionMapping:", JSON.stringify(user.JurisdictionMapping, null, 2));
    //         // console.log("Is Array:", Array.isArray(user.JurisdictionMapping));

    //         if (Array.isArray(user.JurisdictionMapping)) {

    //             for (const project of user.JurisdictionMapping) {

    //                 const unitCode =
    //                     project.ProjectName ||
    //                     project.projectName ||
    //                     project.unitCode ||
    //                     null;

    //                 if (!unitCode) {
    //                     continue;
    //                 }

    //                 // console.log("Searching UnitCode:", unitCode);

    //                 // console.log("================================");
    //                 // console.log("User :", user.Name);
    //                 // console.log("Searching UnitCode :", unitCode);

    //                 const projectId = await getProjectUnitId(
    //                     client,
    //                     unitCode.trim()
    //                 );

    //                 // console.log("Found ProjectId :", projectId);

    //                 if (!projectId) {
    //                     console.log(
    //                         `User: ${user.Name} -> Project Unit not found: ${unitCode}`
    //                     );
    //                     continue;
    //                 }

    //                 if (insertedProjects.has(projectId))
    //                     continue;
    //                 // console.log("Inserting into userProjects...");
    //                 // console.log({
    //                 //     userId,
    //                 //     projectId
    //                 // });

    //                 await insertUserProject(client, userId, projectId);
    //                 const verify = await client.query(
    //                     `SELECT COUNT(*) cnt
    //  FROM "userProjects"
    //  WHERE "userId"=$1`,
    //                     [userId]
    //                 );

    //                 console.log(
    //                     `${user.Name} -> After insert count =`,
    //                     verify.rows[0].cnt
    //                 );

    //                 insertedProjects.add(projectId);
    //                 projectCount++;
    //             }

    //         }

    //         console.log(`Assigned ${projectCount} project(s) to ${user.Name}`);




    //         await client.query("COMMIT");
    //         const verifyAfter = await client.query(
    //             `SELECT COUNT(*) cnt
    //  FROM "userProjects"
    //  WHERE "userId"=$1`,
    //             [userId]
    //         );

    //         console.log(
    //             `${user.Name} -> After commit count =`,
    //             verifyAfter.rows[0].cnt
    //         );
    //         inserted += 1;
    //         console.log(`User Inserted (${projectCount} projects assigned)`);
    //     } catch (error) {
    //         failed += 1;
    //         try {
    //             await client.query("ROLLBACK");
    //         } catch (rollbackError) {
    //             console.error(`Rollback failed for user ${index + 1}:`, rollbackError.message || rollbackError);
    //         }
    //         console.error("====================================");
    //         console.error(`User ${index + 1} failed`);
    //         console.error(`Name        : ${user.Name}`);
    //         console.error(`Mobile      : ${user.Mobile}`);
    //         console.error(`Email       : ${user.Email}`);
    //         console.error(`Error       : ${error.message}`);
    //         console.error("====================================");
    //     } finally {
    //         client.release();
    //     }
    // }

    console.log("Migration Completed");
    console.log(`Total Users : ${users.length}`);
    console.log(`Inserted : ${inserted}`);
    console.log(`Failed : ${failed}`);
}

main().catch((error) => {
    console.error("Migration script failed:", error.message || error);
    process.exit(1);
});

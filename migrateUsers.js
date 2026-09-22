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
        const timestamp = new Date().toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false
        });

        fs.appendFileSync(
            filePath,
            `[${timestamp}]
                ${content}`
        );

    } catch (err) {
        console.error("Failed to write log:", err.message || err);
    }
}

let decryptedPhoneMap = new Map();
const stateCache = new Map();
const districtCache = new Map();
const blockCache = new Map();
const roleCache = new Map();
const cgoCache = new Map();
const projectUnitCache = new Map();

async function initDecryptedPhoneMap(client) {
    const result = await client.query(
        `SELECT "Id", "phoneNumber"
         FROM "users"
         WHERE "phoneNumber" IS NOT NULL`
    );

    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    if (!privateKey) {
        console.warn("Private key not found. Existing encrypted users cannot be matched.");
        return;
    }

    let success = 0;
    let failed = 0;

    for (const row of result.rows) {
        try {
            const decrypted = await decryptStringWithPrivateKey(
                row.phoneNumber,
                privateKey
            );

            const mobile = String(decrypted).trim();
            decryptedPhoneMap.set(mobile, row.Id);
            success++;
        } catch (err) {
            failed++;
            console.log(
                "Unable to decrypt phone for UserId:",
                row.Id
            );
            console.log(
                "Stored Value:",
                row.phoneNumber
            );
            console.log(
                "Reason:",
                err.message
            );
        }
    }

    console.log("--------------------------------");
    console.log("Users Loaded :", result.rows.length);
    console.log("Decrypted :", success);
    console.log("Failed :", failed);
    console.log("--------------------------------");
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
    const result = await client.query(`SELECT "Id" AS id
        FROM "projectUnitDetails"
        WHERE
        LOWER(REPLACE(TRIM("unitCode"), ' ', ''))
=
LOWER(REPLACE(TRIM($1), ' ', ''))
LIMIT 1`,
        [unitCode]
    );

    const projectId = result.rows.length ? String(result.rows[0].id) : null;
    projectUnitCache.set(key, projectId);
    return projectId;
}
async function getProjectsByState(client, stateId) {
    if (!stateId) return [];
    const result = await client.query(
        `SELECT "Id"
        FROM "projectUnitDetails"
        WHERE "stateId"=$1 AND COALESCE("isNigrani", 0) = 1`,
        [stateId]
    );

    return result.rows.map(r => String(r.Id));
}

async function getProjectsByDistrict(client, districtId) {
    if (!districtId) return [];
    const result = await client.query(
        `SELECT "Id"
        FROM "projectUnitDetails"
        WHERE "districtId"=$1 AND COALESCE("isNigrani", 0) = 1
        `,
        [districtId]
    );
    return result.rows.map(r => String(r.Id));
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
LIKE '%' || LOWER(REGEXP_REPLACE($1,'[^a-zA-Z0-9]','','g')) || '%'
        LIMIT 1
        `,
        [normalized]
    );

    const stateIdResult = result.rows.length ? result.rows[0].id : null;
    stateCache.set(normalized, stateIdResult);
    return stateIdResult;
}

async function getCgoId(client, cgoName) {
    if (!cgoName) return null;
    const normalized = normalizeName(cgoName);
    if (cgoCache.has(normalized)) {
        return cgoCache.get(normalized);
    }

    const result = await client.query(
        `
        SELECT "Id" AS id
        FROM "cgos"
        WHERE
            LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
LIKE '%' || LOWER(REGEXP_REPLACE($1,'[^a-zA-Z0-9]','','g')) || '%'
        LIMIT 1
        `,
        [normalized]
    );

    const cgoIdResult = result.rows.length ? result.rows[0].id : null;
    cgoCache.set(normalized, cgoIdResult);
    return cgoIdResult;
}

async function getProjectsByCgo(client, cgoId) {
    if (!cgoId) return [];
    const result = await client.query(
        `SELECT p."Id"
        FROM "projectUnitDetails" p
        INNER JOIN "projects" pr ON pr."Id" = p."projectId"
        WHERE pr."cgoId" = $1 AND COALESCE(p."isNigrani", 0) = 1`,
        [cgoId]
    );

    return result.rows.map(r => String(r.Id));
}

async function getCgoLocation(client, cgoId, districtName) {
    if (!cgoId) return null;

    const locationQuery = `SELECT p."stateId", p."districtId"
        FROM "projectUnitDetails" p
        INNER JOIN "projects" pr ON pr."Id" = p."projectId"
        LEFT JOIN "districts" d ON d."Id" = p."districtId"
        WHERE pr."cgoId" = $1
          AND p."stateId" IS NOT NULL
          AND p."districtId" IS NOT NULL
          ${districtName
            ? `AND LOWER(REGEXP_REPLACE(d."name", '[^a-zA-Z0-9]', '', 'g'))
            = LOWER(REGEXP_REPLACE($2, '[^a-zA-Z0-9]', '', 'g'))`
            : ''}
        ORDER BY p."Id"
        LIMIT 1`;
    const result = await client.query(
        locationQuery,
        districtName ? [cgoId, districtName] : [cgoId]
    );

    if (result.rows.length || !districtName) {
        return result.rows.length ? result.rows[0] : null;
    }

    const fallbackResult = await client.query(
        locationQuery.replace(
            `AND LOWER(REGEXP_REPLACE(d."name", '[^a-zA-Z0-9]', '', 'g'))
            = LOWER(REGEXP_REPLACE($2, '[^a-zA-Z0-9]', '', 'g'))`,
            ''
        ),
        [cgoId]
    );
    return fallbackResult.rows.length ? fallbackResult.rows[0] : null;
}

async function getDistrictId(client, districtName, stateId) {
    if (!districtName) return null;
    const normalized = normalizeName(districtName);
    const key = `${stateId || 'null'}|${normalized}`;
    if (districtCache.has(key)) {
        return districtCache.get(key);
    }
    const result = await client.query(
        `SELECT "Id" AS id
        FROM "districts"
        WHERE
         LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
=
         LOWER(REGEXP_REPLACE($1,'[^a-zA-Z0-9]','','g'))
            ${stateId ? 'AND "stateId" = $2' : ''}
        LIMIT 1
        `,
        stateId ? [normalized, stateId] : [normalized]
    );

    const districtIdResult = result.rows.length ? result.rows[0].id : null;
    districtCache.set(key, districtIdResult);
    return districtIdResult;
}

async function getDistrictLocation(client, districtName) {
    if (!districtName) return null;
    const normalized = normalizeName(districtName);
    const result = await client.query(
        `SELECT "Id" AS "districtId", "stateId"
        FROM "districts"
        WHERE LOWER(REGEXP_REPLACE("name",'[^a-zA-Z0-9]','','g'))
        = LOWER(REGEXP_REPLACE($1,'[^a-zA-Z0-9]','','g'))
        LIMIT 1`,
        [normalized]
    );

    return result.rows.length ? result.rows[0] : null;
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
LIKE '%' || LOWER(REGEXP_REPLACE($1,'[^a-zA-Z0-9]','','g')) || '%'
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

    const roleLookupLabels = normalized === "cgo officer"
        ? ["CGO Field Officer"]
        : [roleLabel];
    let roleId = null;
    for (const roleLookupLabel of roleLookupLabels) {
        roleId = await findScalar(
            client,
            `SELECT "Id" AS id
             FROM "roles"
             WHERE LOWER("label") = LOWER($1) OR LOWER("name") = LOWER($1)
             LIMIT 1`,
            [roleLookupLabel]
        );
        if (roleId) break;
    }
    roleCache.set(normalized, roleId);
    return roleId;
}


function truncate(value, maxLength) {
    if (value == null) return null;
    return String(value).slice(0, maxLength);
}

async function findExistingUserId(client, user) {
    if (!user.Mobile) {
        return null;
    }
    const normalized = String(user.Mobile).trim();
    // First check in memory
    if (decryptedPhoneMap.has(normalized)) {
        return decryptedPhoneMap.get(normalized);
    }
    // Fallback: check database
    const result = await client.query(
        `SELECT "Id", "phoneNumber"
         FROM "users"
         WHERE "phoneNumber" IS NOT NULL`
    );

    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    for (const row of result.rows) {
        let phone = row.phoneNumber;
        try {
            phone = await decryptStringWithPrivateKey(phone, privateKey);
        } catch {
            // already plain text
        }

        if (String(phone).trim() === normalized) {
            decryptedPhoneMap.set(normalized, row.Id);
            return row.Id;
        }
    }

    return null;
}

async function validateUserLocation(client, user) {
    // Validate the user's location BEFORE ANY INSERT, UPDATE,
    // project assignment, or project deletion.
    //
    // Final location rules:
    // - State: validate when supplied.
    // - District: validate when supplied.
    // - Block: OPTIONAL for all designations, including Field Officer.
    // - District/State/Field Officers may have a NULL Block.
    //
    // If a Block is supplied, it must belong to the matched District.
    // Therefore, State + District matching is required before a supplied

    // Block can be accepted.
    //
    // IMPORTANT:
    // This function is called AFTER mobile/designation deduplication,
    // so validation is applied to the FINAL retained designation:
    //
    // State Officer > District Officer > Field Officer.

    let stateId = null;
    let districtId = null;
    let blockId = null;
    let cgoId = null;
    const isCgoOfficer = String(user.Designation || '').trim().toLowerCase() === 'cgo officer';

    if (isCgoOfficer) {
        cgoId = await getCgoId(client, user.State);
        if (!cgoId) {
            throw new Error(`CGO not found : ${user.State}`);
        }

        const districtLocation = await getDistrictLocation(
            client,
            user.District
        ) || await getCgoLocation(
            client,
            cgoId,
            user.District
        );
        if (!districtLocation) {
            throw new Error(`District not found : ${user.District}`);
        }

        stateId = districtLocation.stateId;
        districtId = districtLocation.districtId;

        return {
            stateId,
            districtId,
            blockId,
            cgoId
        };
    }

    // ============================================================

    // STATE VALIDATION
    // ============================================================
    if (user.State) {
        stateId = await getStateId(
            client,
            user.State
        );

        if (!stateId) {
            cgoId = await getCgoId(
                client,
                user.State
            );

            if (!cgoId) {
                throw new Error(
                    `State not found : ${user.State}`
                );
            }
        }
    }

    // ============================================================
    // DISTRICT VALIDATION
    // ============================================================

    // District must exactly match the selected State after normalization.

    // This prevents a District from another State from being accepted.

    // A District must always be validated against its State.
    // Therefore, when District is supplied, State is also required.

    if (user.District && !stateId && !cgoId) {
        throw new Error(
            `State is required to validate District : ${user.District}`
        );
    }

    if (user.District && stateId) {
        districtId = await getDistrictId(
            client,
            user.District,
            stateId
        );
        if (!districtId) {
            throw new Error(
                stateId
                    ? `District not found : ${user.District} for State : ${user.State}`
                    : `District not found : ${user.District}`
            );
        }
    }

    // ============================================================
    // BLOCK VALIDATION
    // BLOCK IS OPTIONAL FOR ALL DESIGNATIONS
    // ============================================================
    // Field Officer is allowed to have Block = NULL/empty.
    // If Block is supplied, it must belong to the matched District.
    // State/District mismatch is rejected before any DB change.
    if (user.Block && stateId) {
        if (!districtId) {
            throw new Error(
                `District is required to validate Block : ${user.Block}`
            );
        }
        blockId = await getBlockId(
            client,
            user.Block,
            districtId
        );

        if (!blockId) {
            throw new Error(
                `Block not found : ${user.Block} for District : ${user.District}`
            );
        }
    } else {
        // Block is optional, including for Field Officer.
        blockId = null;
    }
    return {
        stateId,
        districtId,
        blockId,
        cgoId
    };
}

async function getExistingUserProjectIds(client, userId) {
    const result = await client.query(
        `SELECT "projectId" FROM "userProjects" WHERE "userId" = $1`,
        [String(userId)]
    );
    return new Set(result.rows.map((row) => String(row.projectId)));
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
    const normalizedMobile = user.Mobile ? String(user.Mobile).trim() : null;
    const username = user.Name && normalizedMobile
        ? `${user.Name.trim()}_${normalizedMobile}`
            .replace(/\s+/g, "_")          // Replace spaces with underscore
            .replace(/[^a-zA-Z0-9_]/g, "") // Remove special characters
        : normalizedMobile;
    let encryptedPhone = null;
    if (normalizedMobile) {
        if (!publicKey) {
            console.warn("WARNING: LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined. Storing phoneNumber as plaintext.");
            encryptedPhone = normalizedMobile;
        } else {
            encryptedPhone = await encryptStringWithPublicKey(normalizedMobile, publicKey);
        }
    }

    const query = `INSERT INTO "users" (
      "Id", "phoneNumber", "name", "isActive", "createdAt", "updatedAt",
      "profilePath", "username", "roleId", "email", "passwordHash", "firstName",
      "lastName", "stateId", "districtId", "blockId", "cgoId", "legacyId", "alternateEmailId",
      "designation", "nodelOfficerName", "gender", "userType", "userRights",
      "status", "central", "lastLogin", "token", "passUpdatedCount",
      "numLoginFailDateTime", "isFirst"
    ) VALUES (
      $1,$2,$3,$4,now(),now(),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29
    )`;

    const params = [
        id,
        encryptedPhone,
        user.Name || null,
        true,
        null,
        username,
        truncate(user.roleId, 15),
        user.Email || null,
        passwordHash,
        null,
        null,
        truncate(user.stateId, 15),
        truncate(user.districtId, 15),
        truncate(user.blockId, 15),
        truncate(user.cgoId, 15),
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
        SELECT
            $1::varchar(15),
            $2::text,
            unit."Id"::text,
            CASE
                WHEN COALESCE(unit."noOfUnitsCompleted", 0) > 0
                    OR COALESCE(unit."noOfUnitsFunctional", 0) > 0
                    OR COALESCE(unit."noOfUnitsCompletedNotFunctional", 0) > 0
                    THEN 'Completed'
                WHEN COALESCE(unit."noOfUnitsWorkInProgress", 0) > 0
                    THEN 'Work In Progress'
                WHEN COALESCE(unit."noOfUnitsNotStarted", 0) > 0
                    THEN 'Not Started'
                ELSE NULL
            END,
            now(),
            now(),
            $4,
            $5,
            $6
        FROM "projectUnitDetails" unit
        WHERE unit."Id" = $3::text

        ON CONFLICT ("userId", "projectId") WHERE "isActive" = true
        DO UPDATE SET
            "status" = EXCLUDED."status",
            "updatedAt" = now()
    `;
    const result = await client.query(query, [
        truncate(uuidv4().replace(/-/g, ""), 15),
        String(userId),
        String(projectId),
        null,
        true,
        1
    ]);

    return result.rowCount === 1;
}

async function updateExistingUserProjectStatuses(client, userId, projectIds) {
    if (!userId || projectIds.size === 0) return 0;

    const projectIdList = Array.from(projectIds).map(String);
    const placeholders = projectIdList
        .map((_, index) => `$${index + 2}::text`)
        .join(",");
    const result = await client.query(
        `UPDATE "userProjects" assignment
        SET
            "status" = CASE
                WHEN COALESCE(unit."noOfUnitsCompleted", 0) > 0
                    OR COALESCE(unit."noOfUnitsFunctional", 0) > 0
                    OR COALESCE(unit."noOfUnitsCompletedNotFunctional", 0) > 0
                    THEN 'Completed'
                WHEN COALESCE(unit."noOfUnitsWorkInProgress", 0) > 0
                    THEN 'Work In Progress'
                WHEN COALESCE(unit."noOfUnitsNotStarted", 0) > 0
                    THEN 'Not Started'
                ELSE NULL
            END,
            "updatedAt" = now()
        FROM "projectUnitDetails" unit
        WHERE assignment."userId" = $1::text
          AND assignment."projectId" = unit."Id"::text
          AND assignment."projectId" IN (${placeholders})
          AND assignment."isActive" = true`,
        [String(userId), ...projectIdList]
    );

    return result.rowCount;
}

async function updateAllUserProjectStatuses(client) {
    const result = await client.query(`
        UPDATE "userProjects" assignment
        SET
            "status" = CASE
                WHEN COALESCE(unit."noOfUnitsCompleted", 0) > 0
                    OR COALESCE(unit."noOfUnitsFunctional", 0) > 0
                    OR COALESCE(unit."noOfUnitsCompletedNotFunctional", 0) > 0
                    THEN 'Completed'
                WHEN COALESCE(unit."noOfUnitsWorkInProgress", 0) > 0
                    THEN 'Work In Progress'
                WHEN COALESCE(unit."noOfUnitsNotStarted", 0) > 0
                    THEN 'Not Started'
                ELSE NULL
            END,
            "updatedAt" = now()
        FROM "projectUnitDetails" unit
        WHERE assignment."projectId" = unit."Id"::text
          AND assignment."isActive" = true
    `);

    return result.rowCount;
}

async function deleteUserProjectsNotIn(client, userId, keepProjectIds = new Set()) {
    if (!userId) return;
    if (keepProjectIds.size === 0) {
        await client.query(
            `DELETE FROM "userProjects" WHERE "userId" = $1`,
            [String(userId)]
        );
        return;
    }
    const normalizedKeepProjectIds = Array.from(keepProjectIds).map((id) => String(id));
    const params = [String(userId), ...normalizedKeepProjectIds];
    const placeholders = Array.from({ length: normalizedKeepProjectIds.length }, (_, index) => `$${index + 2}::text`).join(",");
    await client.query(
        `DELETE FROM "userProjects" WHERE "userId" = $1::text AND "projectId" NOT IN (${placeholders})`,
        params
    );
}

async function main() {
    console.log("Connecting Database...");
    const fileContent = fs.readFileSync(USERS_FILE, "utf8");
    const users = JSON.parse(fileContent);
    // ============================================================
    // USER DEDUPLICATION RULE - MOBILE UNIQUE + JURISDICTION PRIORITY
    // ============================================================
    // Mobile number is the ONLY unique identifier.
    // Priority when the same mobile occurs with multiple designations:
    // State Officer > District Officer > Field Officer.
    // Therefore: State + District + Field -> State;
    // State + District -> State; State + Field -> State;
    // District + Field -> District.
    // Lower-priority mappings are NOT merged into the retained user.
    // Multiple records with the SAME highest-priority designation have
    // their jurisdiction mappings merged.
    // Existing DB users are updated later using the retained designation.
    // ============================================================
    const normalizedUsers = new Map();
    function normalizeMobileForDeduplication(mobile) {
        if (mobile === null || mobile === undefined) return null;
        const value = String(mobile).trim();
        if (!value) return null;
        return value.replace(/\D/g, '') || null;
    }

    function normalizeDesignationForDeduplication(designation) {
        return String(designation || '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ');
    }

    function getDesignationPriority(designation) {
        const normalized = normalizeDesignationForDeduplication(designation);
        if (normalized === 'state officer') return 3;
        if (normalized === 'district officer') return 2;
        if (normalized === 'field officer') return 1;
        return 0;
    }

    function mergeMissingUserDetails(target, source) {
        if (!target.Name && source.Name) target.Name = source.Name;
        if (!target.Email && source.Email) target.Email = source.Email;
        if (!target.Designation && source.Designation) target.Designation = source.Designation;
        if (!target.State && source.State) target.State = source.State;
        if (!target.District && source.District) target.District = source.District; if (!target.Block && source.Block) target.Block = source.Block;
    }

    function mergeJurisdictionMappings(target, source) {
        if (!Array.isArray(source.JurisdictionMapping)) return;
        target.JurisdictionMapping = target.JurisdictionMapping || [];
        target.JurisdictionMapping.push(...source.JurisdictionMapping);
    }

    for (let index = 0; index < users.length; index++) {
        const user = users[index];
        const mobileKey = normalizeMobileForDeduplication(user.Mobile);
        // No mobile: cannot safely deduplicate by mobile.
        const dedupeKey = mobileKey
            ? `mobile:${mobileKey}`
            : `__no_mobile_${index}`;
        const incomingPriority = getDesignationPriority(user.Designation);
        if (!normalizedUsers.has(dedupeKey)) {
            normalizedUsers.set(dedupeKey, {
                ...user,
                Mobile: mobileKey || user.Mobile || null,
                JurisdictionMapping: Array.isArray(user.JurisdictionMapping)
                    ? [...user.JurisdictionMapping]
                    : [],
            });
            continue;
        }

        const existing = normalizedUsers.get(dedupeKey);
        const existingPriority = getDesignationPriority(existing.Designation);
        // Incoming designation has higher priority. Replace the retained
        // record completely and DO NOT inherit lower-priority mappings.
        if (incomingPriority > existingPriority) {
            normalizedUsers.set(dedupeKey, {
                ...user,
                Mobile: mobileKey || user.Mobile || null,
                JurisdictionMapping: Array.isArray(user.JurisdictionMapping)
                    ? [...user.JurisdictionMapping]
                    : [],
            });
            continue;
        }
        // Existing designation has higher priority. Ignore the incoming
        // lower-priority record and its mappings.

        if (existingPriority > incomingPriority) {
            continue;
        }

        // Same designation priority: merge mappings/details because they
        // represent the same mobile/user at the same priority level.

        mergeJurisdictionMappings(existing, user);
        mergeMissingUserDetails(existing, user);
    }

    const dedupedUsers = Array.from(normalizedUsers.values());
    console.log(`Reading ${users.length} users from users.json...`);
    console.log(
        `Processing ${dedupedUsers.length} unique users after mobile-number deduplication...`
    );
    console.log(
        "USER UNIQUENESS RULE: Mobile number only"
    );
    console.log(
        "DUPLICATE MOBILE RULE: State Officer > District Officer > Field Officer"
    );
    console.log(
        "LOCATION RULE: Block is optional for all designations; supplied Block must match District"
    );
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
        const refreshedAssignmentCount = await updateAllUserProjectStatuses(client);
        console.log(
            `Refreshed status for ${refreshedAssignmentCount} active project assignment(s)`
        );
        for (let index = 0; index < dedupedUsers.length; index++) {
            const user = dedupedUsers[index];
            console.log(
                `Processing User ${index + 1} (${user.Name})...`
            );
            try {
                const userId = await findExistingUserId(client, user);
                let validatedLocation;
                try {
                    validatedLocation = await validateUserLocation(
                        client,
                        user
                    );
                } catch (locationError) {
                    // If user already exists but location is invalid,
                    // remove the existing user and its project assignments.
                    if (userId) {

                        console.log(
                            `INVALID LOCATION - Removing existing user: ${user.Name} (${user.Mobile})`
                        );

                        await client.query("BEGIN");

                        try {

                            // First remove project assignments
                            await client.query(
                                `DELETE FROM "userProjects" WHERE "userId" = $1`,
                                [String(userId)]
                            );

                            // Then remove the user
                            await client.query(
                                `DELETE FROM "users" WHERE "Id" = $1`,
                                [String(userId)]
                            );

                            await client.query("COMMIT");

                            const removedMsg = `
                                    ========================================
                                    USER REMOVED - INVALID LOCATION
                                    Name        : ${user.Name}
                                    Mobile      : ${user.Mobile}
                                    State       : ${user.State}
                                    District    : ${user.District}
                                    Block       : ${user.Block}
                                    Designation : ${user.Designation}
                                    Reason      : ${locationError.message}
                                    ========================================
                                    `;

                            console.log(removedMsg);
                            writeLog(FAILED_LOG, removedMsg);

                            failed++;

                            // Do not continue normal migration for this user
                            continue;

                        } catch (deleteError) {

                            await client.query("ROLLBACK");

                            throw deleteError;
                        }
                    }

                    // New user with invalid location:
                    // don't insert anything.
                    throw locationError;
                }

                const existingProjectIds = userId
                    ? await getExistingUserProjectIds(client, userId)
                    : new Set();
                const targetProjectIds = new Set();
                // ============================================================
                // FINAL PROJECT ASSIGNMENT RULE
                // ============================================================
                // Project     -> only ProjectName(s) present in JSON
                // State       -> all isNigrani=1 projects for that state
                // District    -> all isNigrani=1 projects for that district
                // Designation -> NEVER used to assign projects
                // Set         -> prevents duplicate project for same user
                // ============================================================

                if (Array.isArray(user.JurisdictionMapping)) {
                    for (const jurisdiction of user.JurisdictionMapping) {
                        const type = String(
                            jurisdiction.Jurisdiction_Type || ""
                        ).trim().toLowerCase();
                        // ----------------------------------------------------
                        // PROJECT JURISDICTION
                        // ----------------------------------------------------

                        if (type === "project") {
                            const unitCode =
                                jurisdiction.ProjectName ||
                                jurisdiction.projectName ||
                                jurisdiction.unitCode;
                            if (!unitCode) continue;
                            const projectId = await getProjectUnitId(
                                client,
                                String(unitCode).trim()
                            );
                            if (projectId) {
                                targetProjectIds.add(String(projectId));
                            }
                            continue;
                        }

                        // ----------------------------------------------------
                        // STATE JURISDICTION
                        // ----------------------------------------------------
                        if (type === "state") {
                            const stateName =
                                jurisdiction.State || user.State;
                            const stateId = await getStateId(
                                client,
                                stateName
                            );
                            if (!stateId) {
                                const cgoId = await getCgoId(
                                    client,
                                    stateName
                                );
                                if (cgoId) {
                                    const cgoProjects =
                                        await getProjectsByCgo(
                                            client,
                                            cgoId
                                        );
                                    for (const projectId of cgoProjects) {
                                        targetProjectIds.add(String(projectId));
                                    }
                                    continue;
                                }
                                throw new Error(
                                    `State not found : ${stateName}`
                                );
                            }
                            const stateProjects =
                                await getProjectsByState(
                                    client,
                                    stateId
                                );
                            for (const projectId of stateProjects) {
                                targetProjectIds.add(String(projectId));
                            }
                            continue;
                        }

                        // ----------------------------------------------------
                        // DISTRICT JURISDICTION
                        // ----------------------------------------------------
                        if (type === "district") {
                            const stateName =
                                jurisdiction.State || user.State;
                            const districtName =
                                jurisdiction.District || user.District;
                            const stateId = await getStateId(
                                client,
                                stateName
                            );
                            if (!stateId) {
                                const cgoId = await getCgoId(
                                    client,
                                    stateName
                                );
                                if (cgoId) {
                                    const cgoProjects =
                                        await getProjectsByCgo(
                                            client,
                                            cgoId
                                        );
                                    for (const projectId of cgoProjects) {
                                        targetProjectIds.add(String(projectId));
                                    }
                                    continue;
                                }
                                throw new Error(
                                    `State not found : ${stateName}`
                                );
                            }
                            const districtId = await getDistrictId(
                                client,
                                districtName,
                                stateId
                            );
                            if (!districtId) {
                                throw new Error(
                                    `District not found : ${districtName}`
                                );
                            }
                            const districtProjects =
                                await getProjectsByDistrict(
                                    client,
                                    districtId
                                );
                            for (const projectId of districtProjects) {
                                targetProjectIds.add(String(projectId));
                            }
                            continue;
                        }
                    }
                }
                // IMPORTANT:
                // Do NOT assign projects based on Designation.
                // Only Jurisdiction_Type determines the target projects.

                const targetProjectIdsSet = targetProjectIds;
                console.log("TARGET PROJECT IDS:", Array.from(targetProjectIdsSet).sort((a, b) => String(a).localeCompare(String(b))));
                const pendingProjectIds =
                    Array.from(targetProjectIdsSet)
                        .map(String)
                        .filter(projectId =>
                            !existingProjectIds.has(String(projectId))
                        );
                const obsoleteProjectIds =
                    Array.from(existingProjectIds)
                        .map(String)
                        .filter(projectId =>
                            !targetProjectIdsSet.has(String(projectId))
                        );
                console.log("================================");
                console.log("User :", user.Name);
                console.log("Projects/Jurisdictions in JSON :", Array.isArray(user.JurisdictionMapping) ? user.JurisdictionMapping.length : 0);
                console.log("Matched Projects :", targetProjectIds.size);
                console.log("Existing Projects :", existingProjectIds.size);
                console.log("Projects To Add :", pendingProjectIds.length);
                console.log("Projects To Delete :", obsoleteProjectIds.length);
                console.log("================================");
                // Exact sync against current JSON mapping.

                // If the JSON no longer includes a project, we remove it from userProjects.

                // If the mapping is empty, the user's project list is cleared.

                //                 if (userId && pendingProjectIds.length === 0 && obsoleteProjectIds.length === 0) {

                //                     const skipUserMsg = `

                // ========================================

                // SKIPPED USER

                // Name        : ${user.Name}
                // Email       : ${user.Email}
                // Mobile      : ${user.Mobile}
                // Reason      : Existing user with no new projects or updates
                // ========================================
                // `;
                //                     console.log(skipUserMsg);
                //                     writeLog(SKIPPED_LOG, skipUserMsg);
                //                     continue;
                //                 }
                if (userId && pendingProjectIds.length === 0 && obsoleteProjectIds.length === 0) {
                    console.log(`No changes for ${user.Name}`);
                }

                await client.query("BEGIN");
                let activeUserId = userId;
                if (!activeUserId) {
                    // ===== NEW USER =====
                    const stateId = validatedLocation.stateId;
                    const districtId = validatedLocation.districtId;
                    const blockId = validatedLocation.blockId;
                    const cgoId = validatedLocation.cgoId;
                    const roleId = await getRoleId(
                        client,
                        user.Designation || "Field Officer"
                    );
                    if (!roleId) {
                        throw new Error(`Role not found : ${user.Designation}`);
                    }
                    user.stateId = stateId;
                    user.districtId = districtId;
                    user.blockId = blockId;
                    user.cgoId = cgoId;
                    user.roleId = roleId;
                    activeUserId = await insertUser(client, user);
                    if (user.Mobile) {
                        decryptedPhoneMap.set(String(user.Mobile).trim(), activeUserId);
                    }
                }
                else {
                    // ===== EXISTING USER =====
                    const stateId = validatedLocation.stateId;
                    const districtId = validatedLocation.districtId;
                    const blockId = validatedLocation.blockId;
                    const cgoId = validatedLocation.cgoId;
                    const roleId = await getRoleId(
                        client,
                        user.Designation || "Field Officer"
                    );

                    const normalizedMobile = user.Mobile
                        ? String(user.Mobile).trim()
                        : null;

                    let username = user.Name && normalizedMobile
                        ? `${user.Name.trim()}_${normalizedMobile}`
                            .replace(/\s+/g, "_")
                            .replace(/[^a-zA-Z0-9_]/g, "")
                        : normalizedMobile;

                    // Check username collision with another user
                    const usernameCheck = await client.query(
                        `
                            SELECT "Id"
                            FROM "users"
                            WHERE "username" = $1
                            AND "Id" <> $2
                            LIMIT 1
                            `,
                        [
                            username,
                            String(activeUserId)
                        ]
                    );

                    // Username belongs to another user.
                    // Keep current user's existing username.
                    if (usernameCheck.rows.length > 0) {

                        const currentUsernameResult = await client.query(
                            `
                            SELECT "username"
                            FROM "users"
                            WHERE "Id" = $1
                            LIMIT 1
                            `,
                            [String(activeUserId)]
                        );

                        if (currentUsernameResult.rows.length > 0) {
                            username = currentUsernameResult.rows[0].username;
                        }
                    }

                    await client.query(
                        `UPDATE "users"
                            SET
                        "name"=$1,
                        "username"=$2,
                        "email"=$3,
                        "stateId"=$4,
                        "districtId"=$5,
                        "blockId"=$6,
                        "roleId"=$7,
                        "designation"=$8,
                        "cgoId"=$9,
                        "updatedAt"=now()           
                            WHERE "Id"=$10`,
                        [
                            user.Name || null,
                            username,
                            user.Email || null,
                            stateId,
                            districtId,
                            blockId,
                            roleId,
                            user.Designation,
                            cgoId,
                            activeUserId
                        ]
                    );
                }   // <<< ELSE CLOSES HERE
                let deletedCount = 0;
                if (activeUserId && obsoleteProjectIds.length > 0) {
                    await deleteUserProjectsNotIn(
                        client,
                        activeUserId,
                        targetProjectIdsSet
                    );
                    deletedCount = obsoleteProjectIds.length;
                } else if (activeUserId && targetProjectIdsSet.size === 0 && existingProjectIds.size > 0) {
                    await deleteUserProjectsNotIn(
                        client,
                        activeUserId,
                        targetProjectIdsSet
                    );
                    deletedCount = existingProjectIds.size;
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
                const updatedStatusCount = await updateExistingUserProjectStatuses(
                    client,
                    activeUserId,
                    targetProjectIdsSet
                );
                if (updatedStatusCount > 0) {
                    console.log(
                        `Updated status for ${updatedStatusCount} existing project assignment(s)`
                    );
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
                    Projects : ${finalCheck.rows[0].cnt}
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
    console.log("Migration Completed");
    console.log(`Total Users : ${users.length}`);
    console.log(`Inserted : ${inserted}`);
    console.log(`Failed : ${failed}`);
}
main().catch((error) => {
    console.error("Migration script failed:", error.message || error);
    process.exit(1);
});
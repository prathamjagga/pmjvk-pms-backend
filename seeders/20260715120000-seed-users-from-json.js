"use strict";
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { encryptStringWithPublicKey, decryptStringWithPrivateKey } = require("../utils/crypto");
const { normalizeName } = require("../utils/normalize");
const { genrateUUI } = require("../utils/generateUniqueId");
require("dotenv").config();

const PUBLIC_KEY = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY || null;
if (!PUBLIC_KEY) {
    console.warn(
        "WARNING: LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined. Phone numbers will be inserted raw into the users table."
    );
}

const USERS_FILE = path.join(__dirname, "../users.json");
const PASSWORD_SALT_ROUNDS = 10;
const CHUNK_SIZE = 200;

function normalizeKey(value) {
    return value == null ? null : String(normalizeName(value)).trim().toLowerCase();
}

function readUsersJson() {
    const raw = fs.readFileSync(USERS_FILE, "utf8");
    return JSON.parse(raw);
}

async function buildExistingUserMaps(sequelize) {
    const emailMap = new Map();
    const phoneMap = new Map();
    const [rows] = await sequelize.query('SELECT "Id", "email", "phoneNumber" FROM "users" WHERE "email" IS NOT NULL OR "phoneNumber" IS NOT NULL');

    const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;

    for (const row of rows) {
        if (row.email) {
            emailMap.set(String(row.email).trim().toLowerCase(), row.Id);
        }
        if (row.phoneNumber) {
            const phone = String(row.phoneNumber).trim();
            if (phone.startsWith("eyJ") && privateKey) {
                try {
                    const decrypted = await decryptStringWithPrivateKey(phone, privateKey);
                    phoneMap.set(String(decrypted).trim(), row.Id);
                } catch (err) {
                    // ignore invalid encrypted phone values
                }
            } else {
                phoneMap.set(phone, row.Id);
            }
        }
    }

    return { emailMap, phoneMap };
}

async function loadLookupMaps(sequelize) {
    const maps = {
        roles: new Map(),
        states: new Map(),
        districts: new Map(),
        blocks: new Map(),
        projects: new Map(),
    };

    const [roles] = await sequelize.query('SELECT "Id", "label", "name" FROM "roles"');
    for (const role of roles) {
        if (role.label) {
            maps.roles.set(String(role.label).trim().toLowerCase(), role.Id);
        }
        if (role.name) {
            maps.roles.set(String(role.name).trim().toLowerCase(), role.Id);
        }
    }

    const [states] = await sequelize.query('SELECT "Id", "name" FROM "states"');
    for (const state of states) {
        if (state.name) {
            maps.states.set(normalizeKey(state.name), state.Id);
        }
    }

    const [districts] = await sequelize.query('SELECT "Id", "name", "stateId" FROM "districts"');
    for (const district of districts) {
        if (district.name) {
            maps.districts.set(`${district.stateId || "null"}|${normalizeKey(district.name)}`, district.Id);
        }
    }

    const [blocks] = await sequelize.query('SELECT "Id", "name", "districtId" FROM "blocks"');
    for (const block of blocks) {
        if (block.name) {
            maps.blocks.set(`${block.districtId || "null"}|${normalizeKey(block.name)}`, block.Id);
        }
    }

    const [projects] = await sequelize.query('SELECT "Id", "unitCode" FROM "projectUnitDetails"');
    for (const project of projects) {
        if (project.unitCode) {
            maps.projects.set(String(project.unitCode).trim().toLowerCase(), project.Id);
        }
    }

    return maps;
}

async function cleanupDuplicateUserProjects(sequelize) {
    await sequelize.query(`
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
    WHERE "Id" IN (SELECT id FROM to_delete);
  `);
}

async function createUniqueIndex(sequelize) {
    await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS userprojects_userid_projectid_unique
    ON "userProjects"("userId", "projectId");
  `);
}

async function bulkInsertInChunks(queryInterface, table, rows) {
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
        const chunk = rows.slice(i, i + CHUNK_SIZE);
        if (chunk.length > 0) {
            await queryInterface.bulkInsert(table, chunk, {});
        }
    }
}

module.exports = {
    async up(queryInterface, Sequelize) {
        const sequelize = queryInterface.sequelize;
        const usersJson = readUsersJson();
        const now = new Date();

        const { emailMap, phoneMap } = await buildExistingUserMaps(sequelize);
        const lookup = await loadLookupMaps(sequelize);
        await cleanupDuplicateUserProjects(sequelize);
        await createUniqueIndex(sequelize);

        const existingUserIds = new Set();
        const usersToInsert = [];
        const userProjectsByUserId = new Map();
        const pendingEmailMap = new Map();
        const pendingPhoneMap = new Map();

        for (const user of usersJson) {
            const emailKey = user.Email ? String(user.Email).trim().toLowerCase() : null;
            const phoneKey = user.Mobile ? String(user.Mobile).trim() : null;

            let userId = null;
            if (emailKey && emailMap.has(emailKey)) {
                userId = emailMap.get(emailKey);
            } else if (phoneKey && phoneMap.has(phoneKey)) {
                userId = phoneMap.get(phoneKey);
            } else if (emailKey && pendingEmailMap.has(emailKey)) {
                userId = pendingEmailMap.get(emailKey);
            } else if (phoneKey && pendingPhoneMap.has(phoneKey)) {
                userId = pendingPhoneMap.get(phoneKey);
            }

            const projectIds = new Set();
            if (Array.isArray(user.JurisdictionMapping)) {
                for (const project of user.JurisdictionMapping) {
                    const unitCode = project.ProjectName || project.projectName || project.unitCode || null;
                    if (!unitCode) continue;
                    const projectId = lookup.projects.get(String(unitCode).trim().toLowerCase());
                    if (projectId) {
                        projectIds.add(projectId);
                    }
                }
            }

            if (projectIds.size === 0 && userId) {
                continue;
            }

            if (!userId) {
                const emailExistsInPending = emailKey && pendingEmailMap.has(emailKey);
                const phoneExistsInPending = phoneKey && pendingPhoneMap.has(phoneKey);
                if (emailExistsInPending) {
                    userId = pendingEmailMap.get(emailKey);
                } else if (phoneExistsInPending) {
                    userId = pendingPhoneMap.get(phoneKey);
                }
            }

            if (!userId) {
                const roleKey = String(user.Designation || "Field Officer").trim().toLowerCase();
                const roleId = lookup.roles.get(roleKey) || null;
                const stateId = user.State ? lookup.states.get(normalizeKey(user.State)) : null;
                const districtId = user.District
                    ? lookup.districts.get(`${stateId || "null"}|${normalizeKey(user.District)}`)
                    : null;
                const blockId = user.Block
                    ? lookup.blocks.get(`${districtId || "null"}|${normalizeKey(user.Block)}`)
                    : null;

                userId = genrateUUI();
                const mobileValue = user.Mobile ? String(user.Mobile).trim() : null;
                const password = mobileValue && mobileValue.length >= 4 ? mobileValue.slice(-4) : "1234";
                const passwordHash = bcrypt.hashSync(password, PASSWORD_SALT_ROUNDS);

                const emailValue = user.Email ? String(user.Email).trim() : null;
                const usernameValue = emailValue || mobileValue || null;
                const phoneNumberValue = mobileValue
                    ? PUBLIC_KEY
                        ? await encryptStringWithPublicKey(mobileValue, PUBLIC_KEY)
                        : mobileValue
                    : null;

                const userRow = {
                    Id: userId,
                    phoneNumber: phoneNumberValue,
                    name: user.Name || null,
                    firstName: null,
                    lastName: null,
                    username: usernameValue,
                    roleId,
                    email: emailValue,
                    passwordHash,
                    stateId,
                    districtId,
                    blockId,
                    designation: user.Designation || null,
                    isActive: true,
                    createdAt: now,
                    updatedAt: now,
                };

                usersToInsert.push(userRow);
                if (emailKey) pendingEmailMap.set(emailKey, userId);
                if (phoneKey) pendingPhoneMap.set(phoneKey, userId);
            }

            if (projectIds.size > 0) {
                if (!userProjectsByUserId.has(userId)) {
                    userProjectsByUserId.set(userId, new Set());
                }
                const projectSet = userProjectsByUserId.get(userId);
                for (const projectId of projectIds) {
                    projectSet.add(projectId);
                }
            }

            if (emailKey && emailMap.has(emailKey)) {
                existingUserIds.add(userId);
            } else if (phoneKey && phoneMap.has(phoneKey)) {
                existingUserIds.add(userId);
            }
        }

        const existingProjectMap = new Map();
        if (existingUserIds.size > 0) {
            const userIdsArray = Array.from(existingUserIds).map((id) => `'${id}'`).join(",");
            const [rows] = await sequelize.query(
                `SELECT "userId", "projectId" FROM "userProjects" WHERE "userId" IN (${userIdsArray})`
            );
            for (const row of rows) {
                existingProjectMap.set(`${row.userId}|${row.projectId}`, true);
            }
        }

        const finalProjectRows = [];
        for (const [userId, projectSet] of userProjectsByUserId.entries()) {
            for (const projectId of projectSet) {
                const key = `${userId}|${projectId}`;
                if (!existingProjectMap.has(key)) {
                    existingProjectMap.set(key, true);
                    finalProjectRows.push({
                        Id: genrateUUI(),
                        userId,
                        projectId,
                        status: "Assigned",
                        createdAt: now,
                        updatedAt: now,
                        isActive: true,
                        isManu: 1,
                    });
                }
            }
        }

        if (usersToInsert.length > 0) {
            await bulkInsertInChunks(queryInterface, "users", usersToInsert);
        }
        if (finalProjectRows.length > 0) {
            await bulkInsertInChunks(queryInterface, "userProjects", finalProjectRows);
        }

        console.log(`Users inserted: ${usersToInsert.length}`);
        console.log(`User-project assignments inserted: ${finalProjectRows.length}`);
    },

    async down(queryInterface, Sequelize) {
        const usersJson = readUsersJson();
        const emails = usersJson
            .map((user) => user.Email)
            .filter(Boolean)
            .map((email) => String(email).trim());

        const { Op } = Sequelize;
        const existingUsers = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "users" WHERE "email" IN (${emails.map((_, i) => `$${i + 1}`).join(",")})`,
            {
                bind: emails,
                type: queryInterface.sequelize.QueryTypes.SELECT,
            }
        );

        const userIds = existingUsers.map((row) => row.Id);
        if (userIds.length > 0) {
            await queryInterface.bulkDelete(
                "userProjects",
                { userId: { [Op.in]: userIds } },
                {}
            );
            await queryInterface.bulkDelete(
                "users",
                { Id: { [Op.in]: userIds } },
                {}
            );
        }
    },
};

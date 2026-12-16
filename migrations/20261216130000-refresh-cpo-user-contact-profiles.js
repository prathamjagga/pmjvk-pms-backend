"use strict";

require("dotenv").config();

const {
    decryptStringWithPrivateKey,
    encryptStringWithPublicKey,
} = require("../utils/crypto");
const {
    CONTACTS,
    splitName,
    parseEmails,
    resolveContactLocation,
    findConflictingTargetPhones,
    validateEmbeddedData,
} = require("./20261216110000-sync-cpo-user-contact-profiles-and-passwords");

const CPO_MARKER = "CPO Appointment Order 09.12.2026";
const EXPECTED_CONTACT_COUNT = 82;

const decryptStoredValue = async (value, privateKey) => {
    if (!value) return null;
    const stored = String(value);
    if (!stored.startsWith("eyJ") && !stored.startsWith("forge:")) {
        return stored.trim();
    }
    return decryptStringWithPrivateKey(stored, privateKey);
};

const buildProfileUpdates = async ({
    contact,
    location,
    user,
    phoneConflict,
    publicKey,
    privateKey,
}) => {
    const [
        ,
        ,
        name,
        designation,
        department,
        phoneNumber,
        rawEmail,
    ] = contact;
    const { firstName, lastName } = splitName(name);
    const emails = parseEmails(rawEmail);
    const [currentPhone, currentUsername] = await Promise.all([
        decryptStoredValue(user.phoneNumber, privateKey),
        decryptStoredValue(user.username, privateKey),
    ]);

    const values = {
        firstName,
        lastName,
        name,
        designation,
        department,
        email: await encryptStringWithPublicKey(emails[0], publicKey),
        alternateEmailId:
            emails.length > 1
                ? await encryptStringWithPublicKey(
                      emails.slice(1).join("; "),
                      publicKey
                  )
                : null,
        stateId: location.state.Id,
        districtId: location.district.Id,
    };

    let phoneChanged = false;
    if (!phoneConflict) {
        values.phoneNumber = await encryptStringWithPublicKey(
            phoneNumber,
            publicKey
        );
        values.username = await encryptStringWithPublicKey(
            phoneNumber,
            publicKey
        );
        phoneChanged =
            String(currentPhone || "").replace(/\D/g, "").slice(-10) !==
                phoneNumber ||
            String(currentUsername || "").replace(/\D/g, "").slice(-10) !==
                phoneNumber;
    }

    if (phoneChanged) {
        values.tokenVersion = Number(user.tokenVersion || 1) + 1;
    }

    return { values, phoneChanged, skippedPhoneUpdate: phoneConflict };
};

const buildContactTargets = (contacts, states, districts, users) => {
    const byDistrict = new Map();
    for (const user of users) {
        if (user.nodelOfficerName !== CPO_MARKER) continue;
        const key = `${user.stateId}|${user.districtId}`;
        if (byDistrict.has(key)) {
            throw new Error("More than one marked CPO account exists for a district");
        }
        byDistrict.set(key, user);
    }
    if (byDistrict.size !== EXPECTED_CONTACT_COUNT) {
        throw new Error(
            `Expected ${EXPECTED_CONTACT_COUNT} marked CPO accounts; found ${byDistrict.size}`
        );
    }

    return contacts.flatMap((contact) => {
        const location = resolveContactLocation(contact, states, districts);
        const key = `${location.state.Id}|${location.district.Id}`;
        const canonicalUser = byDistrict.get(key);
        if (!canonicalUser) {
            throw new Error(
                `No existing marked CPO account maps to district ${contact[1]}`
            );
        }
        const targets = [
            {
                contact,
                location,
                user: canonicalUser,
                canonical: true,
            },
        ];
        for (const user of users) {
            if (
                user.Id !== canonicalUser.Id &&
                user.isActive === true &&
                String(user.stateId) === String(location.state.Id) &&
                String(user.districtId) === String(location.district.Id)
            ) {
                targets.push({
                    contact,
                    location,
                    user,
                    canonical: false,
                });
            }
        }
        return targets;
    });
};

module.exports = {
    async up(queryInterface, Sequelize) {
        validateEmbeddedData();
        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        const privateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
        if (!publicKey || !privateKey) {
            throw new Error(
                "Both login credential encryption keys must be configured for the CPO profile refresh"
            );
        }

        const transaction = await queryInterface.sequelize.transaction();
        try {
            const userTable = await queryInterface.describeTable("users");
            if (!userTable.department) {
                await queryInterface.addColumn(
                    "users",
                    "department",
                    { type: Sequelize.TEXT, allowNull: true },
                    { transaction }
                );
            }

            const roles = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "roles" WHERE "name" = :name OR "label" = :label',
                {
                    replacements: {
                        name: "CPO",
                        label: "Central Prabhari Officer",
                    },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (roles.length !== 1) {
                throw new Error("CPO role is missing or ambiguous");
            }

            const states = await queryInterface.sequelize.query(
                'SELECT "Id", "name" FROM "states"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const districts = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "stateId" FROM "districts"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const users = await queryInterface.sequelize.query(
                `SELECT "Id", "name", "firstName", "lastName",
                        "stateId", "districtId", "phoneNumber", "username",
                        "tokenVersion", "nodelOfficerName", "isActive"
                 FROM "users"
                 WHERE "roleId" = :roleId
                   AND COALESCE("isDeleted", 0) = 0`,
                {
                    replacements: { roleId: roles[0].Id },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const targets = buildContactTargets(
                CONTACTS,
                states,
                districts,
                users
            );

            const targetPhones = new Set(
                CONTACTS.map((contact) => String(contact[5]))
            );
            const canonicalIds = targets
                .filter(({ canonical }) => canonical)
                .map(({ user }) => user.Id);
            const otherUsers = await queryInterface.sequelize.query(
                `SELECT "Id", "phoneNumber", "username"
                 FROM "users"
                 WHERE "Id" NOT IN (:canonicalIds)
                   AND COALESCE("isDeleted", 0) = 0
                   AND ("phoneNumber" IS NOT NULL OR "username" IS NOT NULL)`,
                {
                    replacements: { canonicalIds },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const conflictingPhones = await findConflictingTargetPhones(
                otherUsers,
                targetPhones,
                privateKey
            );

            let skippedPhoneUpdates = 0;
            const now = new Date();
            for (const { contact, location, user, canonical } of targets) {
                const phoneConflict =
                    !canonical ||
                    conflictingPhones.has(String(contact[5]));
                const { values, skippedPhoneUpdate } =
                    await buildProfileUpdates({
                        contact,
                        location,
                        user,
                        phoneConflict,
                        publicKey,
                        privateKey,
                    });
                if (skippedPhoneUpdate) skippedPhoneUpdates += 1;
                values.updatedAt = now;

                await queryInterface.bulkUpdate(
                    "users",
                    values,
                    { Id: user.Id },
                    { transaction }
                );
            }

            await transaction.commit();
            console.info(
                `CPO contact refresh updated ${targets.length} existing accounts; skipped ${skippedPhoneUpdates} phone update(s) due to conflicts`
            );
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down() {
        throw new Error(
            "CPO contact refresh is irreversible; restore prior user fields from a database backup"
        );
    },

    buildContactTargets,
    buildProfileUpdates,
};

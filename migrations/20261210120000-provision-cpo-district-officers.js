"use strict";

require("dotenv").config();

const bcrypt = require("bcryptjs");
const { genrateUUI } = require("../utils/generateUniqueId");
const { encryptStringWithPublicKey } = require("../utils/crypto");
const { OFFICERS } = require("../scripts/provisionCpoDistrictOfficers");

const normalizeName = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

const splitName = (name) => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return {
        firstName: parts[0] || name,
        lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
    };
};

const usernameFor = (name, stateName, districtName) =>
    `cpo_${normalizeName(stateName)}_${normalizeName(districtName)}_${normalizeName(name)}`
        .toLowerCase();

const aliases = new Map([
    ["UTTARDINAJPUR", "UTTARDINAJPUR"],
    ["CHHATRAPATISAMBHAJINAGAR", "AURANGABAD"],
    ["TUTICORIN", "THOOTHUKUDI"],
    ["KHERI", "LAKHIMPURKHERI"],
    ["SANTKABIRNAGAR", "SANTKABEERNAGAR"],
    ["SOUTH24PARGANAS", "24PARAGANASSOUTH"],
]);

module.exports = {
    async up(queryInterface, Sequelize) {
        const password = process.env.CPO_PROVISION_PASSWORD;
        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        if (!password || password.length < 8) {
            throw new Error(
                "Set CPO_PROVISION_PASSWORD with at least 8 characters before deploying this migration"
            );
        }
        if (!publicKey) {
            throw new Error(
                "Set LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY before deploying this migration"
            );
        }

        const transaction = await queryInterface.sequelize.transaction();
        try {
            const cpoRoles = await queryInterface.sequelize.query(
                'SELECT "Id" FROM "roles" WHERE "name" = :name OR "label" = :label LIMIT 1',
                {
                    replacements: {
                        name: "CPO",
                        label: "Central Prabhari Officer",
                    },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            if (cpoRoles.length === 0) {
                throw new Error("CPO role is missing");
            }
            const cpoRoleId = cpoRoles[0].Id;
            const passwordHash = await bcrypt.hash(password, 10);

            const states = await queryInterface.sequelize.query(
                'SELECT "Id", "name" FROM "states"',
                { type: Sequelize.QueryTypes.SELECT, transaction }
            );
            const stateByName = new Map(
                states.map((state) => [normalizeName(state.name), state])
            );

            for (const [stateName, districtName, name, designation] of OFFICERS) {
                const state = stateByName.get(normalizeName(stateName));
                if (!state) continue;
                const districts = await queryInterface.sequelize.query(
                    'SELECT "Id", "name" FROM "districts" WHERE "stateId" = :stateId',
                    {
                        replacements: { stateId: state.Id },
                        type: Sequelize.QueryTypes.SELECT,
                        transaction,
                    }
                );
                const target = normalizeName(districtName);
                const alias = aliases.get(target);
                const district = districts.find(
                    (row) =>
                        normalizeName(row.name) === target ||
                        (alias && normalizeName(row.name) === alias)
                );
                if (!district) continue;

                const existing = await queryInterface.sequelize.query(
                    `SELECT "Id" FROM "users"
                     WHERE "name" = :name
                       AND "stateId" = :stateId
                       AND "districtId" = :districtId
                       AND COALESCE("isDeleted", 0) = 0
                     LIMIT 1`,
                    {
                        replacements: {
                            name,
                            stateId: state.Id,
                            districtId: district.Id,
                        },
                        type: Sequelize.QueryTypes.SELECT,
                        transaction,
                    }
                );

                const { firstName, lastName } = splitName(name);
                let userId;
                if (existing.length > 0) {
                    userId = existing[0].Id;
                    await queryInterface.bulkUpdate(
                        "users",
                        {
                            firstName,
                            lastName,
                            designation,
                            nodelOfficerName:
                                "CPO Appointment Order 09.12.2026",
                            roleId: cpoRoleId,
                            stateId: state.Id,
                            districtId: district.Id,
                            isActive: true,
                            isDeleted: 0,
                            updatedAt: new Date(),
                        },
                        { Id: userId },
                        { transaction }
                    );
                } else {
                    userId = genrateUUI();
                    const username = usernameFor(name, stateName, districtName);
                    await queryInterface.bulkInsert(
                        "users",
                        [
                            {
                                Id: userId,
                                firstName,
                                lastName,
                                name,
                                designation,
                                nodelOfficerName:
                                    "CPO Appointment Order 09.12.2026",
                                username: await encryptStringWithPublicKey(
                                    username,
                                    publicKey
                                ),
                                passwordHash,
                                roleId: cpoRoleId,
                                stateId: state.Id,
                                districtId: district.Id,
                                isActive: true,
                                isDeleted: 0,
                                status: 1,
                                createdAt: new Date(),
                                updatedAt: new Date(),
                            },
                        ],
                        { transaction }
                    );
                }

                const projects = await queryInterface.sequelize.query(
                    `SELECT p."Id"
                     FROM "projects" p
                     WHERE p."isPmjvk" = 1
                       AND p."stateId" = :stateId
                       AND p."districtId" = :districtId
                       AND EXISTS (
                         SELECT 1 FROM "projectUnitDetails" pud
                         WHERE pud."projectId" = p."Id"
                           AND pud."isNigrani" = 1
                           AND COALESCE(pud."isDeleted", 0) = 0
                           AND COALESCE(pud."droppedUnit", 0) <= 0
                           AND COALESCE(pud."noOfUnitsTobedropped", 0) <= 0
                       )`,
                    {
                        replacements: {
                            stateId: state.Id,
                            districtId: district.Id,
                        },
                        type: Sequelize.QueryTypes.SELECT,
                        transaction,
                    }
                );

                for (const project of projects) {
                    const existingAssignment =
                        await queryInterface.sequelize.query(
                            `SELECT "Id" FROM "cpo_cno_project_assignments"
                             WHERE "userId" = :userId
                               AND "projectId" = :projectId
                             LIMIT 1`,
                            {
                                replacements: {
                                    userId,
                                    projectId: project.Id,
                                },
                                type: Sequelize.QueryTypes.SELECT,
                                transaction,
                            }
                        );
                    if (existingAssignment.length > 0) {
                        await queryInterface.bulkUpdate(
                            "cpo_cno_project_assignments",
                            {
                                status: "ASSIGNED",
                                isActive: true,
                                assignedAt: new Date(),
                                updatedAt: new Date(),
                            },
                            { Id: existingAssignment[0].Id },
                            { transaction }
                        );
                    } else {
                        await queryInterface.bulkInsert(
                            "cpo_cno_project_assignments",
                            [
                                {
                                    Id: genrateUUI(),
                                    userId,
                                    projectId: project.Id,
                                    assignedBy: null,
                                    status: "ASSIGNED",
                                    isActive: true,
                                    assignedAt: new Date(),
                                    remarks:
                                        "Provisioned from CPO appointment order",
                                    createdAt: new Date(),
                                    updatedAt: new Date(),
                                },
                            ],
                            { transaction }
                        );
                    }
                }
            }

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            await queryInterface.sequelize.query(
                `DELETE FROM "cpo_cno_project_assignments"
                 WHERE "remarks" = :remarks
                   AND "userId" IN (
                     SELECT "Id" FROM "users"
                     WHERE "nodelOfficerName" = :marker
                   )`,
                {
                    replacements: {
                        remarks: "Provisioned from CPO appointment order",
                        marker: "CPO Appointment Order 09.12.2026",
                    },
                    transaction,
                }
            );
            await queryInterface.sequelize.query(
                `DELETE FROM "users"
                 WHERE "nodelOfficerName" = :marker`,
                {
                    replacements: {
                        marker: "CPO Appointment Order 09.12.2026",
                    },
                    transaction,
                }
            );
            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },
};

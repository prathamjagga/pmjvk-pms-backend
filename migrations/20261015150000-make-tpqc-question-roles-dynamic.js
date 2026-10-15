"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

const ROLE_ALIASES = {
    FO: ["field officer"],
    TPQA: [
        "tpqa",
        "third party quality assurance",
        "third party quality assessment",
        "third party quality agency",
    ],
    STATE: ["state agency"],
    DISTRICT: ["district agency"],
    IA: ["implementing agency", "ia (implementing agency)"],
};

const normalize = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

const valuesOf = (role) => [
    normalize(role.name),
    normalize(role.label),
];

const roleIdsForLegacyValue = (value, roles) => {
    const normalizedValue = normalize(value).toUpperCase();
    if (normalizedValue === "ALL") {
        return roles.filter((role) => role.isTPQA).map((role) => role.Id);
    }

    const aliases = ROLE_ALIASES[normalizedValue];
    if (aliases) {
        const normalizedAliases = aliases.map(normalize);
        return roles
            .filter((role) =>
                valuesOf(role).some((roleValue) =>
                    normalizedAliases.includes(roleValue)
                )
            )
            .map((role) => role.Id);
    }

    return roles.some((role) => String(role.Id) === String(value))
        ? [String(value)]
        : [];
};

module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            await queryInterface.addColumn(
                "roles",
                "isTPQA",
                {
                    type: Sequelize.BOOLEAN,
                    allowNull: false,
                    defaultValue: false,
                },
                { transaction }
            );

            const [roleRows] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            const tpqaRoleExists = roleRows.some((role) =>
                valuesOf(role).some((value) =>
                    ROLE_ALIASES.TPQA.map(normalize).includes(value)
                )
            );

            if (!tpqaRoleExists) {
                const now = new Date();
                const tpqaRole = {
                    Id: genrateUUI(),
                    name: "TPQA",
                    label: "TPQA",
                    isTPQA: true,
                    createdAt: now,
                    updatedAt: now,
                };
                await queryInterface.bulkInsert(
                    "roles",
                    [tpqaRole],
                    { transaction }
                );
                roleRows.push(tpqaRole);
            }

            const eligibleNames = new Set(
                Object.values(ROLE_ALIASES).flat().map(normalize)
            );

            for (const role of roleRows) {
                if (
                    valuesOf(role).some((value) => eligibleNames.has(value))
                ) {
                    await queryInterface.bulkUpdate(
                        "roles",
                        { isTPQA: true },
                        { Id: role.Id },
                        { transaction }
                    );
                    role.isTPQA = true;
                } else {
                    role.isTPQA = false;
                }
            }

            if (!roleRows.some((role) => role.isTPQA)) {
                throw new Error(
                    "No TPQC roles matched the configured role names; refusing to migrate question applicability"
                );
            }

            await queryInterface.sequelize.query(
                'ALTER TABLE "tpqc_questions" ALTER COLUMN "applicableRole" DROP DEFAULT',
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" TYPE TEXT
             USING "applicableRole"::text`,
                { transaction }
            );

            const [questionRows] = await queryInterface.sequelize.query(
                'SELECT "Id", "applicableRole" FROM "tpqc_questions"',
                { transaction }
            );

            for (const question of questionRows) {
                const oldValue = question.applicableRole;
                let requestedValues;
                try {
                    const parsed = JSON.parse(oldValue);
                    requestedValues = Array.isArray(parsed) ? parsed : [parsed];
                } catch {
                    requestedValues = [oldValue];
                }

                const roleIds = [
                    ...new Set(
                        requestedValues.flatMap((value) =>
                            roleIdsForLegacyValue(value, roleRows)
                        )
                    ),
                ];

                if (roleIds.length === 0) {
                    throw new Error(
                        `Unable to map applicable role for TPQC question ${question.Id}`
                    );
                }

                await queryInterface.bulkUpdate(
                    "tpqc_questions",
                    { applicableRole: JSON.stringify(roleIds) },
                    { Id: question.Id },
                    { transaction }
                );
            }

            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" TYPE JSONB
             USING "applicableRole"::jsonb`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" SET DEFAULT '[]'::jsonb`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                'ALTER TABLE "tpqc_questions" ALTER COLUMN "applicableRole" SET NOT NULL',
                { transaction }
            );

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            await queryInterface.sequelize.query(
                'ALTER TABLE "tpqc_questions" ALTER COLUMN "applicableRole" DROP DEFAULT',
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" TYPE TEXT
             USING "applicableRole"::text`,
                { transaction }
            );

            const [roleRows] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label", "isTPQA" FROM "roles"',
                { transaction }
            );
            const [questionRows] = await queryInterface.sequelize.query(
                'SELECT "Id", "applicableRole" FROM "tpqc_questions"',
                { transaction }
            );
            const allEligibleIds = roleRows
                .filter((role) => role.isTPQA)
                .map((role) => String(role.Id))
                .sort();
            const legacyCodeByRoleId = new Map();

            for (const [legacyCode, aliases] of Object.entries(ROLE_ALIASES)) {
                const normalizedAliases = aliases.map(normalize);
                for (const role of roleRows) {
                    if (
                        valuesOf(role).some((value) =>
                            normalizedAliases.includes(value)
                        )
                    ) {
                        legacyCodeByRoleId.set(String(role.Id), legacyCode);
                    }
                }
            }

            for (const question of questionRows) {
                let applicableRoleIds;
                try {
                    const parsed = JSON.parse(question.applicableRole);
                    applicableRoleIds = Array.isArray(parsed) ? parsed : [];
                } catch {
                    applicableRoleIds = [];
                }
                applicableRoleIds = applicableRoleIds.map(String).sort();
                const isAllRoles =
                    applicableRoleIds.length === allEligibleIds.length &&
                    applicableRoleIds.every(
                        (roleId, index) => roleId === allEligibleIds[index]
                    );
                const oldValue = isAllRoles
                    ? "ALL"
                    : applicableRoleIds.length === 1
                        ? legacyCodeByRoleId.get(applicableRoleIds[0]) || "ALL"
                        : "ALL";

                await queryInterface.bulkUpdate(
                    "tpqc_questions",
                    { applicableRole: oldValue },
                    { Id: question.Id },
                    { transaction }
                );
            }

            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" TYPE VARCHAR(20)
             USING "applicableRole"::text`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "tpqc_questions"
             ALTER COLUMN "applicableRole" SET DEFAULT 'ALL'`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                'ALTER TABLE "tpqc_questions" ALTER COLUMN "applicableRole" SET NOT NULL',
                { transaction }
            );

            await queryInterface.removeColumn(
                "roles",
                "isTPQA",
                { transaction }
            );

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },
};

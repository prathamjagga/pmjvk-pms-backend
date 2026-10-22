"use strict";

const normalize = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ");

const roleIdByName = (roles, expectedName) => {
    const matches = roles.filter(
        (role) =>
            normalize(role.name) === expectedName ||
            normalize(role.label) === expectedName
    );

    if (matches.length !== 1) {
        throw new Error(
            `Expected one "${expectedName}" role, found ${matches.length}`
        );
    }

    return String(matches[0].Id);
};

const readApplicableRoleIds = (value) => {
    if (Array.isArray(value)) {
        return value.map(String);
    }

    if (typeof value !== "string") {
        return null;
    }

    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.map(String) : null;
    } catch {
        return null;
    }
};

const replaceQuestionRoles = async (
    queryInterface,
    transaction,
    roleMap
) => {
    const [questions] = await queryInterface.sequelize.query(
        'SELECT "Id", "applicableRole" FROM "tpqc_questions"',
        { transaction }
    );

    for (const question of questions) {
        const applicableRoleIds = readApplicableRoleIds(
            question.applicableRole
        );
        if (!applicableRoleIds) {
            continue;
        }

        const updatedRoleIds = [
            ...new Set(
                applicableRoleIds.map(
                    (roleId) => roleMap.get(roleId) || roleId
                )
            ),
        ];

        if (
            updatedRoleIds.length !== applicableRoleIds.length ||
            updatedRoleIds.some(
                (roleId, index) => roleId !== applicableRoleIds[index]
            )
        ) {
            await queryInterface.bulkUpdate(
                "tpqc_questions",
                { applicableRole: JSON.stringify(updatedRoleIds) },
                { Id: question.Id },
                { transaction }
            );
        }
    }
};

module.exports = {
    async up(queryInterface) {
        const transaction =
            await queryInterface.sequelize.transaction();

        try {
            const [roles] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            const roleIds = {
                districtAgency: roleIdByName(roles, "district agency"),
                districtOfficer: roleIdByName(roles, "district officer"),
                stateAgency: roleIdByName(roles, "state agency"),
                stateOfficer: roleIdByName(roles, "state officer"),
            };

            await replaceQuestionRoles(
                queryInterface,
                transaction,
                new Map([
                    [roleIds.districtAgency, roleIds.districtOfficer],
                    [roleIds.stateAgency, roleIds.stateOfficer],
                ])
            );

            await queryInterface.bulkUpdate(
                "roles",
                { isTPQA: true },
                { Id: [roleIds.districtOfficer, roleIds.stateOfficer] },
                { transaction }
            );
            await queryInterface.bulkUpdate(
                "roles",
                { isTPQA: false },
                { Id: [roleIds.districtAgency, roleIds.stateAgency] },
                { transaction }
            );

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface) {
        const transaction =
            await queryInterface.sequelize.transaction();

        try {
            const [roles] = await queryInterface.sequelize.query(
                'SELECT "Id", "name", "label" FROM "roles"',
                { transaction }
            );
            const roleIds = {
                districtAgency: roleIdByName(roles, "district agency"),
                districtOfficer: roleIdByName(roles, "district officer"),
                stateAgency: roleIdByName(roles, "state agency"),
                stateOfficer: roleIdByName(roles, "state officer"),
            };

            await replaceQuestionRoles(
                queryInterface,
                transaction,
                new Map([
                    [roleIds.districtOfficer, roleIds.districtAgency],
                    [roleIds.stateOfficer, roleIds.stateAgency],
                ])
            );

            await queryInterface.bulkUpdate(
                "roles",
                { isTPQA: true },
                { Id: [roleIds.districtAgency, roleIds.stateAgency] },
                { transaction }
            );
            await queryInterface.bulkUpdate(
                "roles",
                { isTPQA: false },
                { Id: [roleIds.districtOfficer, roleIds.stateOfficer] },
                { transaction }
            );

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },
};

"use strict";

const findNullPhoneDuplicate = (accounts) => {
    if (accounts.length < 2) return null;
    if (accounts.length !== 2) {
        throw new Error("Keshav Kumar has an ambiguous number of active CPO accounts");
    }

    const duplicates = accounts.filter((account) => account.phoneNumber === null);
    const keepers = accounts.filter((account) => account.phoneNumber !== null);
    if (duplicates.length !== 1 || keepers.length !== 1) {
        throw new Error(
            "Keshav Kumar CPO accounts do not have one null-phone duplicate and one active-number account"
        );
    }

    const [duplicate] = duplicates;
    const [keeper] = keepers;
    if (
        String(duplicate.stateId) !== String(keeper.stateId) ||
        String(duplicate.districtId) !== String(keeper.districtId)
    ) {
        throw new Error(
            "Keshav Kumar CPO accounts do not map to the same district"
        );
    }
    return duplicate;
};

module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            const accounts = await queryInterface.sequelize.query(
                `SELECT u."Id", u."stateId", u."districtId", u."phoneNumber"
                 FROM "users" u
                 JOIN "roles" r ON r."Id" = u."roleId"
                 WHERE u."name" = :name
                   AND (r."name" = :roleName OR r."label" = :roleLabel)
                   AND COALESCE(u."isActive", FALSE) = TRUE
                   AND COALESCE(u."isDeleted", 0) = 0`,
                {
                    replacements: {
                        name: "Keshav Kumar",
                        roleName: "CPO",
                        roleLabel: "Central Prabhari Officer",
                    },
                    type: Sequelize.QueryTypes.SELECT,
                    transaction,
                }
            );
            const duplicate = findNullPhoneDuplicate(accounts);

            await queryInterface.sequelize.query(
                `UPDATE "cpo_cno_project_assignments" a
                 SET "status" = 'DEALLOCATED',
                     "isActive" = FALSE,
                     "updatedAt" = CURRENT_TIMESTAMP
                 WHERE a."isActive" = TRUE
                   AND a."status" = 'ASSIGNED'
                   AND a."remarks" = 'Automatically assigned from CPO district'
                   AND EXISTS (
                       SELECT 1
                       FROM "users" u
                       JOIN "roles" r ON r."Id" = u."roleId"
                       WHERE u."Id" = a."userId"
                         AND (r."name" = 'CPO' OR r."label" = 'Central Prabhari Officer')
                   )`,
                { transaction }
            );

            if (duplicate) {
                await queryInterface.sequelize.query(
                    `UPDATE "cpo_cno_project_assignments"
                     SET "status" = 'DEALLOCATED',
                         "isActive" = FALSE,
                         "updatedAt" = CURRENT_TIMESTAMP
                     WHERE "userId" = :userId
                       AND "isActive" = TRUE
                       AND "status" = 'ASSIGNED'`,
                    {
                        replacements: { userId: duplicate.Id },
                        transaction,
                    }
                );
                await queryInterface.sequelize.query(
                    `UPDATE "users"
                     SET "isActive" = FALSE,
                         "isDeleted" = 1,
                         "status" = 0,
                         "tokenVersion" = COALESCE("tokenVersion", 1) + 1,
                         "updatedAt" = CURRENT_TIMESTAMP
                     WHERE "Id" = :userId`,
                    {
                        replacements: { userId: duplicate.Id },
                        transaction,
                    }
                );
            }

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down() {
        throw new Error(
            "This CPO account and assignment cleanup is irreversible; restore from a database backup if needed"
        );
    },

    findNullPhoneDuplicate,
};

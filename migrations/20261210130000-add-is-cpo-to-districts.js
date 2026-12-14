"use strict";

const CPO_APPOINTMENT_MARKER = "CPO Appointment Order 09.12.2026";

module.exports = {
    async up(queryInterface, Sequelize) {
        const tableDefinition = await queryInterface.describeTable("districts");
        if (!tableDefinition.isCPO) {
            await queryInterface.addColumn("districts", "isCPO", {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false,
            });
        }

        await queryInterface.sequelize.query(
            `UPDATE "districts" d
             SET "isCPO" = TRUE
             WHERE EXISTS (
               SELECT 1
               FROM "users" u
               JOIN "roles" r ON r."Id" = u."roleId"
               WHERE u."districtId" = d."Id"
                 AND u."stateId" = d."stateId"
                 AND r."name" = 'CPO'
                 AND u."nodelOfficerName" = :marker
                 AND COALESCE(u."isActive", FALSE) = TRUE
                 AND COALESCE(u."isDeleted", 0) = 0
             )`,
            { replacements: { marker: CPO_APPOINTMENT_MARKER } }
        );
    },

    async down(queryInterface) {
        const tableDefinition = await queryInterface.describeTable("districts");
        if (tableDefinition.isCPO) {
            await queryInterface.removeColumn("districts", "isCPO");
        }
    },
};

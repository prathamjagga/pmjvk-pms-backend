"use strict";

require("dotenv").config();

const { encryptStringWithPublicKey } = require("../utils/crypto");
const {
    buildSyncPlan,
    closeDatabase,
} = require("../scripts/syncCpoClientWorkbook");

module.exports = {
    async up(queryInterface) {
        const workbookPath = process.env.CPO_CLIENT_WORKBOOK_PATH;
        if (!workbookPath) {
            throw new Error(
                "Set CPO_CLIENT_WORKBOOK_PATH to the client CPO workbook before running this migration"
            );
        }

        const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        if (!publicKey) {
            throw new Error(
                "LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is missing"
            );
        }

        let plan;
        try {
            plan = await buildSyncPlan(workbookPath);
        } finally {
            await closeDatabase();
        }

        const updates = [];
        for (const update of plan.mobileFieldUpdates) {
            const values = { updatedAt: new Date() };
            if (update.phoneNumberNeedsUpdate) {
                values.phoneNumber = await encryptStringWithPublicKey(
                    update.phoneNumber,
                    publicKey
                );
                values.tokenVersion = Number(update.user.tokenVersion || 1) + 1;
            }
            if (update.usernameNeedsUpdate) {
                values.username = await encryptStringWithPublicKey(
                    update.phoneNumber,
                    publicKey
                );
            }
            updates.push({ userId: update.user.Id, values });
        }

        const transaction = await queryInterface.sequelize.transaction();
        try {
            for (const update of updates) {
                await queryInterface.bulkUpdate(
                    "users",
                    update.values,
                    { Id: update.userId },
                    { transaction }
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
            "CPO mobile-number sync is irreversible; restore the prior user fields from a database backup if needed"
        );
    },
};

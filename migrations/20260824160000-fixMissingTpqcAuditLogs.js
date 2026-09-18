"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        const tableExists = await queryInterface.tableExists(
            "tpqc_audit_logs"
        );

        if (tableExists) {
            console.log(
                "TPQC audit logs table already exists. Skipping creation."
            );
            return;
        }

        console.log(
            "Creating missing tpqc_audit_logs table..."
        );

        await queryInterface.createTable("tpqc_audit_logs", {
            Id: {
                type: Sequelize.STRING(15),
                allowNull: false,
                primaryKey: true,
            },

            userId: {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "users",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            },

            action: {
                type: Sequelize.STRING(100),
                allowNull: false,
            },

            entityType: {
                type: Sequelize.STRING(100),
                allowNull: true,
            },

            entityId: {
                type: Sequelize.STRING(15),
                allowNull: true,
            },

            oldData: {
                type: Sequelize.JSONB,
                allowNull: true,
            },

            newData: {
                type: Sequelize.JSONB,
                allowNull: true,
            },

            ipAddress: {
                type: Sequelize.STRING(100),
                allowNull: true,
            },

            createdAt: {
                allowNull: false,
                type: Sequelize.DATE,
                defaultValue: Sequelize.literal(
                    "CURRENT_TIMESTAMP"
                ),
            },

            updatedAt: {
                allowNull: false,
                type: Sequelize.DATE,
                defaultValue: Sequelize.literal(
                    "CURRENT_TIMESTAMP"
                ),
            },
        });

        await queryInterface.addIndex(
            "tpqc_audit_logs",
            ["userId"],
            {
                name: "idx_tpqc_audit_user",
            }
        );

        await queryInterface.addIndex(
            "tpqc_audit_logs",
            ["entityType", "entityId"],
            {
                name: "idx_tpqc_audit_entity",
            }
        );

        await queryInterface.addIndex(
            "tpqc_audit_logs",
            ["action"],
            {
                name: "idx_tpqc_audit_action",
            }
        );

        console.log(
            "tpqc_audit_logs table created successfully."
        );
    },

    async down(queryInterface) {
        const tableExists = await queryInterface.tableExists(
            "tpqc_audit_logs"
        );

        if (tableExists) {
            await queryInterface.dropTable(
                "tpqc_audit_logs"
            );
        }
    },
};
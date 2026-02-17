"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        // 1. areaTypes
        await queryInterface.createTable("areaTypes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 2. states
        await queryInterface.createTable("states", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 3. districts (Requires states)
        await queryInterface.createTable("districts", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(100), allowNull: false, unique: true },
            stateId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "states",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 4. blocks
        await queryInterface.createTable("blocks", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(100), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(100), allowNull: false, unique: true },
            districtId: {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "districts",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "CASCADE",
            },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 5. financialYears
        await queryInterface.createTable("financialYears", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            value: { type: Sequelize.STRING(9), allowNull: false, unique: true },
            startYear: { type: Sequelize.INTEGER, allowNull: false },
            endYear: { type: Sequelize.INTEGER, allowNull: false },
            isActive: { type: Sequelize.BOOLEAN, defaultValue: true },
            sortOrder: { type: Sequelize.INTEGER, allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 6. organizationTypes
        await queryInterface.createTable("organizationTypes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 7. projectSchemes
        await queryInterface.createTable("projectSchemes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 8. projectTypes
        await queryInterface.createTable("projectTypes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(50), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 9. promoterTypes
        await queryInterface.createTable("promoterTypes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 10. tenderTypes
        await queryInterface.createTable("tenderTypes", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 11. tenderStatuses
        await queryInterface.createTable("tenderStatuses", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(30), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });

        // 12. lineMinisteries
        await queryInterface.createTable("lineMinisteries", {
            Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
            name: { type: Sequelize.STRING(100), allowNull: false, unique: true },
            label: { type: Sequelize.STRING(100), allowNull: false, unique: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
            updatedAt: { type: Sequelize.DATE, allowNull: false },
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.dropTable("blocks");
        await queryInterface.dropTable("districts");
        await queryInterface.dropTable("tenderStatuses");
        await queryInterface.dropTable("tenderTypes");
        await queryInterface.dropTable("states");
        await queryInterface.dropTable("promoterTypes");
        await queryInterface.dropTable("projectTypes");
        await queryInterface.dropTable("projectSchemes");
        await queryInterface.dropTable("organizationTypes");
        await queryInterface.dropTable("financialYears");
        await queryInterface.dropTable("areaTypes");
        await queryInterface.dropTable("lineMinisteries");
    }
};

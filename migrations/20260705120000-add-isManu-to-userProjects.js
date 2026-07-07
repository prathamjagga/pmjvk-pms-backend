"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const tableDefinition = await queryInterface.describeTable("userProjects");

        if (!tableDefinition.isManu) {
            await queryInterface.addColumn("userProjects", "isManu", {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0,
            });
        }

        await queryInterface.sequelize.query(
            `UPDATE "userProjects" SET "isManu" = 0 WHERE "isManu" IS DISTINCT FROM 0`
        );
    },

    async down(queryInterface) {
        const tableDefinition = await queryInterface.describeTable("userProjects");

        if (tableDefinition.isManu) {
            await queryInterface.removeColumn("userProjects", "isManu");
        }
    },
};

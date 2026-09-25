"use strict";

module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.query(
            'ALTER TABLE "tpqc_questionnaires" ALTER COLUMN "archetypeId" DROP NOT NULL'
        );
    },

    async down(queryInterface) {
        await queryInterface.sequelize.query(
            'ALTER TABLE "tpqc_questionnaires" ALTER COLUMN "archetypeId" SET NOT NULL'
        );
    },
};

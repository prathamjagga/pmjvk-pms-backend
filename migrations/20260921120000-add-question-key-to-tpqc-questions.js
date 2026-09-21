"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn("tpqc_questions", "questionKey", {
            type: Sequelize.STRING(100),
            allowNull: true,
        });

        await queryInterface.addIndex("tpqc_questions", ["questionKey"], {
            name: "idx_tpqc_question_key",
        });

        await queryInterface.sequelize.query(
            `UPDATE "tpqc_questions"
       SET "questionKey" = 'assetOptional'
       WHERE "questionKey" IS NULL
         AND LOWER("questionText") IN (
           'is the facility functional?',
           'is the asset operational?'
         )`
        );
    },

    async down(queryInterface) {
        await queryInterface.removeIndex(
            "tpqc_questions",
            "idx_tpqc_question_key"
        );
        await queryInterface.removeColumn("tpqc_questions", "questionKey");
    },
};

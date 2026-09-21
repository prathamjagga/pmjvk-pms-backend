"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        const [rows] = await queryInterface.sequelize.query(
            `SELECT dependent."Id", dependent."visibleWhen", controller."Id" AS "controllerId"
       FROM "tpqc_questions" dependent
       JOIN "tpqc_main_headings" dependent_heading
         ON dependent_heading."Id" = dependent."headingId"
       JOIN "tpqc_main_headings" controller_heading
         ON controller_heading."questionnaireId" = dependent_heading."questionnaireId"
       JOIN "tpqc_questions" controller
         ON controller."headingId" = controller_heading."Id"
       WHERE dependent."visibleWhen" IS NOT NULL
         AND controller."questionText" IN (
           'Is the facility functional?',
           'Is the asset operational?'
         )`
        );

        for (const row of rows) {
            const visibleWhen = Array.isArray(row.visibleWhen)
                ? row.visibleWhen.map((condition) =>
                    condition?.key === "assetOptional"
                        ? { ...condition, key: row.controllerId }
                        : condition
                )
                : row.visibleWhen;

            await queryInterface.sequelize.query(
                `UPDATE "tpqc_questions" SET "visibleWhen" = :visibleWhen WHERE "Id" = :id`,
                {
                    replacements: {
                        visibleWhen: JSON.stringify(visibleWhen),
                        id: row.Id,
                    },
                }
            );
        }

        await queryInterface.removeIndex(
            "tpqc_questions",
            "idx_tpqc_question_key"
        );
        await queryInterface.removeColumn("tpqc_questions", "questionKey");
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.addColumn("tpqc_questions", "questionKey", {
            type: Sequelize.STRING(100),
            allowNull: true,
        });
        await queryInterface.addIndex("tpqc_questions", ["questionKey"], {
            name: "idx_tpqc_question_key",
        });
    },
};
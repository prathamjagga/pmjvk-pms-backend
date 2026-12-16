"use strict";

const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");

const MEDIA_QUESTIONS = [
    {
        questionKey: "photo_asset_exterior",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload a geo-tagged exterior photo of the asset",
        inputType: "PHOTO",
        isRequired: true,
        visibleWhen: {
            questionKey: "geotagged_photos_taken",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 2,
    },
    {
        questionKey: "photo_front_board",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload geotagged photo of the front/PMJVK display board",
        inputType: "PHOTO",
        isRequired: true,
        visibleWhen: {
            questionKey: "geotagged_photos_taken",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 3,
    },
    {
        questionKey: "photo_interior",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload geotagged interior photo",
        inputType: "PHOTO",
        isRequired: true,
        visibleWhen: {
            questionKey: "geotagged_photos_taken",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 4,
    },
    {
        questionKey: "photo_utility_block",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload geotagged utility block photo",
        inputType: "PHOTO",
        isRequired: false,
        visibleWhen: {
            questionKey: "geotagged_photos_taken",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 5,
    },
    {
        questionKey: "photo_interaction",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload geotagged community interaction photo",
        inputType: "PHOTO",
        isRequired: false,
        visibleWhen: {
            questionKey: "geotagged_photos_taken",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 6,
    },
    {
        questionKey: "photo_quality_defect",
        section: "GEO_TAGGING",
        sectionLabel: "H. Geo-tagged Photos",
        questionText: "Upload geo-tagged evidence of the reported quality defect",
        inputType: "PHOTO",
        isRequired: true,
        visibleWhen: {
            questionKey: "quality_defect_present",
            equals: "YES",
        },
        sectionOrder: 8,
        displayOrder: 7,
    },
    {
        questionKey: "community_feedback_video",
        section: "BENEFICIARY_COVERAGE",
        sectionLabel: "B. Questionnaire - Beneficiary Coverage & Catchment Area",
        questionText: "Upload end-user/community feedback video",
        inputType: "VIDEO",
        isRequired: true,
        visibleWhen: {
            questionKey: "community_feedback_video_captured",
            equals: "YES",
        },
        sectionOrder: 6,
        displayOrder: 7,
    },
];

module.exports = {
    MEDIA_QUESTIONS,
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            await queryInterface.addColumn(
                "cpo_cno_inspection_photos",
                "questionKey",
                {
                    type: Sequelize.STRING(100),
                    allowNull: true,
                },
                { transaction }
            );
            await queryInterface.addColumn(
                "cpo_cno_inspection_photos",
                "mediaType",
                {
                    type: Sequelize.STRING(10),
                    allowNull: false,
                    defaultValue: "PHOTO",
                },
                { transaction }
            );
            await queryInterface.addIndex(
                "cpo_cno_inspection_photos",
                ["inspectionId", "questionKey"],
                {
                    name: "idx_cpo_cno_media_inspection_question",
                    transaction,
                }
            );
            await queryInterface.sequelize.query(
                `UPDATE "cpo_cno_inspection_photos"
                 SET "questionKey" = CASE "photoType"
                     WHEN 'FRONT_BOARD' THEN 'photo_front_board'
                     WHEN 'INTERIOR' THEN 'photo_interior'
                     WHEN 'UTILITY_BLOCK' THEN 'photo_utility_block'
                     WHEN 'INTERACTION' THEN 'photo_interaction'
                     ELSE "questionKey"
                 END
                 WHERE "questionKey" IS NULL`,
                { transaction }
            );

            const keys = MEDIA_QUESTIONS.map((question) => question.questionKey);
            const existing = await queryInterface.sequelize.query(
                'SELECT "questionKey" FROM "cpo_cno_questions" WHERE "questionKey" IN (:keys)',
                {
                    replacements: { keys },
                    transaction,
                    type: Sequelize.QueryTypes.SELECT,
                }
            );
            if (existing.length) {
                throw new Error(
                    `Cannot seed CPO/CNO media questions because these keys already exist: ${existing
                        .map((question) => question.questionKey)
                        .join(", ")}`
                );
            }
            const now = new Date();
            const rows = MEDIA_QUESTIONS.map((question) => ({
                ...question,
                Id: genrateUUI(),
                options: JSON.stringify([]),
                visibleWhen: JSON.stringify(question.visibleWhen),
                isActive: true,
                createdBy: null,
                updatedBy: null,
                createdAt: now,
                updatedAt: now,
            }));
            if (rows.length) {
                await queryInterface.bulkInsert(
                    "cpo_cno_questions",
                    rows,
                    { transaction }
                );
            }
            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(queryInterface) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            await queryInterface.bulkDelete(
                "cpo_cno_questions",
                {
                    questionKey: {
                        [Op.in]: MEDIA_QUESTIONS.map(
                            (question) => question.questionKey
                        ),
                    },
                },
                { transaction }
            );
            await queryInterface.removeIndex(
                "cpo_cno_inspection_photos",
                "idx_cpo_cno_media_inspection_question",
                { transaction }
            );
            await queryInterface.removeColumn(
                "cpo_cno_inspection_photos",
                "mediaType",
                { transaction }
            );
            await queryInterface.removeColumn(
                "cpo_cno_inspection_photos",
                "questionKey",
                { transaction }
            );
            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },
};

"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn("tpqc_questions", "visibleWhen", {
            type: Sequelize.JSONB,
            allowNull: true,
        });

        await queryInterface.addColumn("tpqc_assessment_responses", "proof", {
            type: Sequelize.JSONB,
            allowNull: true,
        });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn("tpqc_assessment_responses", "proof");
        await queryInterface.removeColumn("tpqc_questions", "visibleWhen");
    },
};

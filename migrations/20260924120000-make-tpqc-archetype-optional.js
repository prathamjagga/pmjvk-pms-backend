"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.changeColumn(
            "tpqc_questionnaires",
            "archetypeId",
            {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "projectSubTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "RESTRICT",
            }
        );
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.changeColumn(
            "tpqc_questionnaires",
            "archetypeId",
            {
                type: Sequelize.STRING(15),
                allowNull: false,
                references: {
                    model: "projectSubTypes",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "RESTRICT",
            }
        );
    },
};

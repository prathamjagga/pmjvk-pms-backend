"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn(
            "tpqc_assessments",
            "unitId",
            {
                type: Sequelize.STRING(15),
                allowNull: true,
                references: {
                    model: "projectUnitDetails",
                    key: "Id",
                },
                onUpdate: "CASCADE",
                onDelete: "SET NULL",
            }
        );

        await queryInterface.addIndex(
            "tpqc_assessments",
            ["unitId"],
            { name: "idx_tpqc_assessments_unit_id" }
        );
    },

    async down(queryInterface) {
        await queryInterface.removeIndex(
            "tpqc_assessments",
            "idx_tpqc_assessments_unit_id"
        );
        await queryInterface.removeColumn("tpqc_assessments", "unitId");
    },
};

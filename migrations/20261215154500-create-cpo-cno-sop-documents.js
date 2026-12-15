"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable("cpo_cno_sop_documents", {
            sopKey: {
                type: Sequelize.STRING(50),
                allowNull: false,
                primaryKey: true,
            },
            filePath: {
                type: Sequelize.TEXT,
                allowNull: false,
            },
            uploadedBy: {
                type: Sequelize.STRING(15),
                allowNull: false,
            },
            createdAt: {
                type: Sequelize.DATE,
                allowNull: false,
            },
            updatedAt: {
                type: Sequelize.DATE,
                allowNull: false,
            },
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable("cpo_cno_sop_documents");
    },
};

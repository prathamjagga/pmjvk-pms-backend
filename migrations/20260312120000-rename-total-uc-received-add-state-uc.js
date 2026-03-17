"use strict";

module.exports = {
    async up(queryInterface, Sequelize) {
        const tableInfo = await queryInterface.describeTable('projectFinancialDetails');
        
        // 1. Rename total_uc_received -> totalCentralUcReceived
        if (tableInfo['total_uc_received'] && !tableInfo['totalCentralUcReceived']) {
            await queryInterface.renameColumn(
                "projectFinancialDetails",
                "total_uc_received",
                "totalCentralUcReceived"
            );
        }

        // 2. Add new column totalStateUcReceived
        if (!tableInfo['totalStateUcReceived']) {
            await queryInterface.addColumn(
                "projectFinancialDetails",
                "totalStateUcReceived",
                {
                    type: Sequelize.FLOAT,
                    allowNull: true,
                    defaultValue: null,
                }
            );
        }
    },

    async down(queryInterface, Sequelize) {
        // Reverse: rename totalCentralUcReceived back to total_uc_received
        await queryInterface.renameColumn(
            "projectFinancialDetails",
            "totalCentralUcReceived",
            "total_uc_received"
        );

        // Remove the newly added column
        await queryInterface.removeColumn(
            "projectFinancialDetails",
            "totalStateUcReceived"
        );
    },
};

'use strict';

module.exports = {
    up: async (queryInterface, Sequelize) => {
        const tableInfo = await queryInterface.describeTable('vouchers');
        if (!tableInfo['pfmsId']) {
            return queryInterface.addColumn('vouchers', 'pfmsId', {
                type: Sequelize.STRING,
                allowNull: true,
            });
        }
    },

    down: async (queryInterface, Sequelize) => {
        return queryInterface.removeColumn('vouchers', 'pfmsId');
    }
};

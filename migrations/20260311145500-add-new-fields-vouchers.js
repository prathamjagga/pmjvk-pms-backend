'use strict';

module.exports = {
    up: async (queryInterface, Sequelize) => {
        return queryInterface.addColumn('vouchers', 'pfmsId', {
            type: Sequelize.STRING,
            allowNull: true,
        });
    },

    down: async (queryInterface, Sequelize) => {
        return queryInterface.removeColumn('vouchers', 'pfmsId');
    }
};

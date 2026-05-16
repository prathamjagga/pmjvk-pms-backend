'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // Add columns to 'states'
    await queryInterface.addColumn('states', 'lat', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });
    await queryInterface.addColumn('states', 'lng', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });

    // Add columns to 'districts'
    await queryInterface.addColumn('districts', 'lat', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });
    await queryInterface.addColumn('districts', 'lng', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });

    // Add columns to 'blocks'
    await queryInterface.addColumn('blocks', 'lat', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });
    await queryInterface.addColumn('blocks', 'lng', {
      type: Sequelize.DECIMAL(9, 6),
      allowNull: true
    });
  },

  down: async (queryInterface, Sequelize) => {
    // Remove columns from 'blocks'
    await queryInterface.removeColumn('blocks', 'lat');
    await queryInterface.removeColumn('blocks', 'lng');

    // Remove columns from 'districts'
    await queryInterface.removeColumn('districts', 'lat');
    await queryInterface.removeColumn('districts', 'lng');

    // Remove columns from 'states'
    await queryInterface.removeColumn('states', 'lat');
    await queryInterface.removeColumn('states', 'lng');
  }
};

'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('projectMilestones', 'cost', {
      type: Sequelize.DECIMAL(20, 4),
      allowNull: true
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn('projectMilestones', 'cost');
  }
};

'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projectMilestones');
    if (!tableInfo.progress) {
      await queryInterface.addColumn("projectMilestones", "progress", {
          type: Sequelize.INTEGER,
          defaultValue:0
      });
    }
  },

  async down (queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('projectMilestones');
    if (tableInfo.progress) {
      await queryInterface.removeColumn("projectMilestones", "progress");
    }
  }
};

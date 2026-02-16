'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up (queryInterface, Sequelize) {
    await queryInterface.addColumn("projects", "year", {
        type: Sequelize.STRING(4),
    });
    await queryInterface.addColumn("projects", "visitCount", {
        type: Sequelize.INTEGER,
        defaultValue:0
    });
    await queryInterface.addColumn("projects", "progress", {
        type: Sequelize.INTEGER,
        defaultValue:0
    });
  },

  async down (queryInterface, Sequelize) {
    await queryInterface.removeColumn("projects", "year");
    await queryInterface.removeColumn("projects", "visitCount");
    await queryInterface.removeColumn("projects", "progress");
  }
};

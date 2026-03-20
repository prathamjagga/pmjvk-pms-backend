"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // Update all existing vouchers where isActive is null or false to true
    // using raw SQL or queryInterface.bulkUpdate
    await queryInterface.bulkUpdate('vouchers', 
      { isActive: true }, 
      { 
        [Sequelize.Op.or]: [
          { isActive: null },
          { isActive: false }
        ]
      }
    );
  },

  async down(queryInterface, Sequelize) {
    // No easy way to revert this without knowing which were false before, 
    // but typically we don't revert data fixes like this.
  },
};

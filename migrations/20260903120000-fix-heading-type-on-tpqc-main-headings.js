'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('tpqc_main_headings');

    if (!table.headingType) {
      await queryInterface.addColumn('tpqc_main_headings', 'headingType', {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: 'GENERAL',
      });
    }
  },

  async down(queryInterface) {
    const table = await queryInterface.describeTable('tpqc_main_headings');

    if (table.headingType) {
      await queryInterface.removeColumn('tpqc_main_headings', 'headingType');
    }
  },
};

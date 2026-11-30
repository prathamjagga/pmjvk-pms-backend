"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const blocksTable = await queryInterface.describeTable("blocks");
    if (!blocksTable.isABP) {
      await queryInterface.addColumn("blocks", "isABP", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }

    const districtsTable = await queryInterface.describeTable("districts");
    if (!districtsTable.isADP) {
      await queryInterface.addColumn("districts", "isADP", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
    if (!districtsTable.isPMDDKY) {
      await queryInterface.addColumn("districts", "isPMDDKY", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface) {
    const blocksTable = await queryInterface.describeTable("blocks");
    if (blocksTable.isABP) {
      await queryInterface.removeColumn("blocks", "isABP");
    }

    const districtsTable = await queryInterface.describeTable("districts");
    if (districtsTable.isPMDDKY) {
      await queryInterface.removeColumn("districts", "isPMDDKY");
    }
    if (districtsTable.isADP) {
      await queryInterface.removeColumn("districts", "isADP");
    }
  },
};

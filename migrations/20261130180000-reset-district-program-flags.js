"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const districtsTable = await queryInterface.describeTable("districts");
    if (!districtsTable.isADP || !districtsTable.isPMDDKY) {
      throw new Error(
        "District program flag columns are missing; run the schema migration first"
      );
    }

    const transaction = await queryInterface.sequelize.transaction();
    try {
      await queryInterface.bulkUpdate(
        "districts",
        { isADP: null, isPMDDKY: null },
        {
          [Sequelize.Op.or]: [{ isADP: 1 }, { isPMDDKY: 1 }],
        },
        { transaction }
      );

      const remainingFlaggedDistricts = await queryInterface.select(
        null,
        "districts",
        {
          attributes: ["Id"],
          where: {
            [Sequelize.Op.or]: [{ isADP: 1 }, { isPMDDKY: 1 }],
          },
          transaction,
        }
      );
      if (remainingFlaggedDistricts.length) {
        throw new Error("District program flag reset verification failed");
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error(
      "District program flag reset is intentionally irreversible"
    );
  },
};

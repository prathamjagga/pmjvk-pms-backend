"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn("states", "pmjvkSparshSharingRatio", {
      type: Sequelize.STRING(10),
      allowNull: true,
      comment: "SPARSH Centre:State ratio e.g. 60:40 | 90:10",
    });

    // Default all states to 60:40
    await queryInterface.sequelize.query(`
      UPDATE states
         SET "pmjvkSparshSharingRatio" = '60:40'
       WHERE "pmjvkSparshSharingRatio" IS NULL
    `);

    // Special category / NE / Himalayan states → 90:10
    await queryInterface.sequelize.query(`
      UPDATE states
         SET "pmjvkSparshSharingRatio" = '90:10'
       WHERE lower(
               regexp_replace(
                 regexp_replace(btrim(name), '&', 'and', 'g'),
                 '\\s+',
                 ' ',
                 'g'
               )
             ) IN (
               'assam',
               'arunachal pradesh',
               'meghalaya',
               'manipur',
               'mizoram',
               'nagaland',
               'tripura',
               'sikkim',
               'jammu and kashmir',
               'jammu kashmir',
               'himachal pradesh',
               'uttarakhand'
             )
          OR (
               lower(name) LIKE '%jammu%'
           AND lower(name) LIKE '%kashmir%'
             )
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn("states", "pmjvkSparshSharingRatio");
  },
};

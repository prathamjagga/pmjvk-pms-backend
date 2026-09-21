"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS userprojects_userid_projectid_unique;
    `);

    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX userprojects_userid_projectid_unique
      ON "userProjects" ("userId", "projectId")
      WHERE "isActive" = true;
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS userprojects_userid_projectid_unique;
    `);

    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX userprojects_userid_projectid_unique
      ON "userProjects" ("userId", "projectId");
    `);
  },
};

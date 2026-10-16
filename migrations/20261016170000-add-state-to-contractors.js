"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable("contractors");
    if (!table.stateId) {
      await queryInterface.addColumn("contractors", "stateId", { type: Sequelize.STRING(15), allowNull: true });
    }
    await queryInterface.sequelize.query(`CREATE INDEX IF NOT EXISTS contractors_state_id ON "contractors" ("stateId")`);

    // Evidence-based backfill: a contractor already used on vouchers of exactly one State belongs to
    // that State. Contractors used in several States, or never used, are left empty for an admin to set.
    const [reg] = await queryInterface.sequelize.query(`SELECT to_regclass('pmjvkfms."fmsVouchers"') AS t`);
    if (reg[0].t) {
      await queryInterface.sequelize.query(`
        UPDATE "contractors" c SET "stateId" = u."stateId"
        FROM (
          SELECT "contractorId", MIN("stateId") AS "stateId"
          FROM pmjvkfms."fmsVouchers"
          WHERE "contractorId" IS NOT NULL AND "stateId" IS NOT NULL
          GROUP BY "contractorId"
          HAVING COUNT(DISTINCT "stateId") = 1
        ) u
        WHERE c."Id" = u."contractorId" AND c."stateId" IS NULL
      `);
    }
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`DROP INDEX IF EXISTS contractors_state_id`);
    await queryInterface.removeColumn("contractors", "stateId");
  },
};

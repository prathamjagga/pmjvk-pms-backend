"use strict";

const CACHE_TABLES = [
  "projects",
  "projectUnitDetails",
  "projectFinancialDetails",
  "projectMilestones",
  "attachments",
  "userProjects",
  "documents",
];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      CREATE OR REPLACE FUNCTION pms_notify_cache_invalidate()
      RETURNS trigger AS $$
      BEGIN
        PERFORM pg_notify('pms_cache_invalidate', TG_TABLE_NAME);
        RETURN COALESCE(NEW, OLD);
      END;
      $$ LANGUAGE plpgsql;
    `);

    for (const table of CACHE_TABLES) {
      const triggerName = `pms_cache_invalidate_${table}`;
      await sequelize.query(`
        DROP TRIGGER IF EXISTS "${triggerName}" ON "${table}";
        CREATE TRIGGER "${triggerName}"
        AFTER INSERT OR UPDATE OR DELETE ON "${table}"
        FOR EACH ROW EXECUTE PROCEDURE pms_notify_cache_invalidate();
      `);
    }
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    for (const table of CACHE_TABLES) {
      const triggerName = `pms_cache_invalidate_${table}`;
      await sequelize.query(`
        DROP TRIGGER IF EXISTS "${triggerName}" ON "${table}";
      `);
    }

    await sequelize.query(`
      DROP FUNCTION IF EXISTS pms_notify_cache_invalidate();
    `);
  },
};

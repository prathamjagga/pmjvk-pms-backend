"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    const indexes = [
      {
        name: "idx_legacy_ref_status_deleted",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_legacy_ref_status_deleted
          ON pmjvk_uc_legacy (ref_status_id, is_deleted)
        `,
      },
      {
        name: "idx_legacy_state_code",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_legacy_state_code
          ON pmjvk_uc_legacy (state_code)
        `,
      },
      {
        name: "idx_legacy_disct_code",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_legacy_disct_code
          ON pmjvk_uc_legacy (disct_code)
        `,
      },
      {
        name: "idx_legacy_year_approval",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_legacy_year_approval
          ON pmjvk_uc_legacy (year_approval)
        `,
      },
      {
        name: "idx_legacy_msdp_sector_id",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_legacy_msdp_sector_id
          ON pmjvk_uc_legacy (msdp_sector_id)
        `,
      },
      {
        name: "idx_pud_pmjvk_uc_legacy_id",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_pud_pmjvk_uc_legacy_id
          ON "projectUnitDetails" ("pmjvkUcLegacyId")
          WHERE COALESCE("isDeleted", 0) = 0
        `,
      },
      {
        name: "idx_msdp_uc_legacy_id",
        sql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_msdp_uc_legacy_id
          ON msdp_submited_uc_certificate_post_sna (pmjvk_uc_legacy_id)
          WHERE is_deleted = 0
        `,
      },
    ];

    for (const idx of indexes) {
      try {
        console.log(`Creating index ${idx.name}...`);
        await sequelize.query(idx.sql);
        console.log(`Successfully created index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not create index ${idx.name}: ${err.message}`);
      }
    }
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    const indexNames = [
      "idx_legacy_ref_status_deleted",
      "idx_legacy_state_code",
      "idx_legacy_disct_code",
      "idx_legacy_year_approval",
      "idx_legacy_msdp_sector_id",
      "idx_pud_pmjvk_uc_legacy_id",
      "idx_msdp_uc_legacy_id",
    ];

    for (const name of indexNames) {
      try {
        await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS ${name}`);
        console.log(`Dropped index ${name}.`);
      } catch (err) {
        console.warn(`Could not drop index ${name}: ${err.message}`);
      }
    }
  },
};

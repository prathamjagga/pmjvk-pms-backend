"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    const standardIndexes = [
      {
        table: "projects",
        columns: ["pqProjectTypeId"],
        name: "projects_pq_project_type_id_idx",
      },
      {
        table: "projects",
        columns: ["legacyId"],
        name: "projects_legacy_id_idx",
      },
      {
        table: "projects",
        columns: ["blockId"],
        name: "projects_block_id_idx",
      },
    ];

    for (const idx of standardIndexes) {
      try {
        console.log(`Creating index ${idx.name} on ${idx.table}...`);
        await queryInterface.addIndex(idx.table, idx.columns, { name: idx.name });
        console.log(`Successfully created index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not create index ${idx.name}: ${err.message}`);
      }
    }

    const partialIndexes = [
      {
        name: "project_unit_details_active_project_id_id_idx",
        sql: `
          CREATE INDEX IF NOT EXISTS project_unit_details_active_project_id_id_idx
          ON "projectUnitDetails" ("projectId", "Id")
          WHERE COALESCE("isDeleted", 0) != 1
        `,
      },
      {
        name: "project_unit_details_active_state_id_idx",
        sql: `
          CREATE INDEX IF NOT EXISTS project_unit_details_active_state_id_idx
          ON "projectUnitDetails" ("stateId")
          WHERE COALESCE("isDeleted", 0) != 1
        `,
      },
      {
        name: "project_unit_details_active_district_id_idx",
        sql: `
          CREATE INDEX IF NOT EXISTS project_unit_details_active_district_id_idx
          ON "projectUnitDetails" ("districtId")
          WHERE COALESCE("isDeleted", 0) != 1
        `,
      },
      {
        name: "project_unit_details_active_block_id_idx",
        sql: `
          CREATE INDEX IF NOT EXISTS project_unit_details_active_block_id_idx
          ON "projectUnitDetails" ("blockId")
          WHERE COALESCE("isDeleted", 0) != 1 AND "blockId" IS NOT NULL
        `,
      },
      {
        name: "project_unit_details_active_created_at_idx",
        sql: `
          CREATE INDEX IF NOT EXISTS project_unit_details_active_created_at_idx
          ON "projectUnitDetails" ("createdAt" DESC)
          WHERE COALESCE("isDeleted", 0) != 1
        `,
      },
    ];

    for (const idx of partialIndexes) {
      try {
        console.log(`Creating partial index ${idx.name}...`);
        await sequelize.query(idx.sql);
        console.log(`Successfully created partial index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not create partial index ${idx.name}: ${err.message}`);
      }
    }

    const msdpTableExists = await queryInterface.tableExists("msdp_uc_certificate");
    if (msdpTableExists) {
      try {
        console.log(
          "Creating index msdp_uc_certificate_pmjvk_legacy_id_id_idx..."
        );
        await sequelize.query(`
          CREATE INDEX IF NOT EXISTS msdp_uc_certificate_pmjvk_legacy_id_id_idx
          ON msdp_uc_certificate (pmjvk_uc_legacy_id, id)
        `);
        console.log(
          "Successfully created index msdp_uc_certificate_pmjvk_legacy_id_id_idx."
        );
      } catch (err) {
        console.warn(
          `Could not create index msdp_uc_certificate_pmjvk_legacy_id_id_idx: ${err.message}`
        );
      }
    }
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    const standardIndexes = [
      { table: "projects", name: "projects_pq_project_type_id_idx" },
      { table: "projects", name: "projects_legacy_id_idx" },
      { table: "projects", name: "projects_block_id_idx" },
    ];

    for (const idx of standardIndexes) {
      try {
        await queryInterface.removeIndex(idx.table, idx.name);
      } catch (err) {
        console.warn(`Could not remove index ${idx.name}: ${err.message}`);
      }
    }

    const partialIndexNames = [
      "project_unit_details_active_project_id_id_idx",
      "project_unit_details_active_state_id_idx",
      "project_unit_details_active_district_id_idx",
      "project_unit_details_active_block_id_idx",
      "project_unit_details_active_created_at_idx",
      "msdp_uc_certificate_pmjvk_legacy_id_id_idx",
    ];

    for (const name of partialIndexNames) {
      try {
        await sequelize.query(`DROP INDEX IF EXISTS ${name}`);
      } catch (err) {
        console.warn(`Could not drop index ${name}: ${err.message}`);
      }
    }
  },
};

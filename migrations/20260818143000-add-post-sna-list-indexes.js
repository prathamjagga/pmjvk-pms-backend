"use strict";

/** Speeds up list-by-role postSnaPage remaining-UC lookups. */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    const statements = [
      `CREATE INDEX IF NOT EXISTS msdp_uc_certificate_active_legacy_id_idx
       ON msdp_uc_certificate (pmjvk_uc_legacy_id)
       WHERE is_deleted = 0`,
      `CREATE INDEX IF NOT EXISTS fms_sparsh_bill_project_id_idx
       ON pmjvkfms."fmsSparshBill" ("projectId")`,
      `CREATE INDEX IF NOT EXISTS fms_sparsh_bill_project_id_status_3_idx
       ON pmjvkfms."fmsSparshBill" ("projectId")
       WHERE status = 3`,
      `CREATE INDEX IF NOT EXISTS pfms_data_project_id_idx
       ON "pfmsData" ("projectId")`,
    ];

    for (const sql of statements) {
      try {
        await sequelize.query(sql);
      } catch (err) {
        console.warn(`Could not create post-SNA list index: ${err.message}`);
      }
    }
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    const indexes = [
      { sql: `DROP INDEX IF EXISTS msdp_uc_certificate_active_legacy_id_idx` },
      { sql: `DROP INDEX IF EXISTS pmjvkfms.fms_sparsh_bill_project_id_idx` },
      { sql: `DROP INDEX IF EXISTS pmjvkfms.fms_sparsh_bill_project_id_status_3_idx` },
      { sql: `DROP INDEX IF EXISTS pfms_data_project_id_idx` },
    ];
    for (const { sql } of indexes) {
      try {
        await sequelize.query(sql);
      } catch (err) {
        console.warn(`Could not drop post-SNA list index: ${err.message}`);
      }
    }
  },
};

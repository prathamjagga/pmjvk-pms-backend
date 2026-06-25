const db = require('../models');

async function run() {
  const query = `
    WITH 
    ucl_agg AS (
      SELECT
        ucl.id AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(ucl.state_name) AS state_name,
        MAX(ucl.type) AS ucl_type,
        SUM(ucl.units_number) AS number_of_units
      FROM pmjvk_uc_legacy ucl
      WHERE ucl.ref_status_id = 1 AND ucl.is_deleted = 0 AND ucl.state_code = '33'
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code
    ),
    pud_agg AS (
      SELECT
        leg.project_id,
        leg.disct_code,
        MAX(pud.organization) AS pud_organization
      FROM "projectUnitDetails" pud
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = pud."pmjvkUcLegacyId"
      WHERE COALESCE(pud."isDeleted", 0) = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
        AND coalesce(pud."droppedUnit", 0) = 0
      GROUP BY leg.project_id, leg.disct_code
    ),
    final AS (
      SELECT
        ua.legacy_id,
        CASE
          WHEN ua.ucl_type = 'central' THEN pa.pud_organization
          ELSE ua.state_name
        END AS state_name,
        ua.number_of_units
      FROM ucl_agg ua
      LEFT JOIN pud_agg pa ON ua.project_id = pa.project_id AND ua.disct_code = pa.disct_code
    )
    SELECT state_name, SUM(number_of_units) as total_units, COUNT(*) as project_count
    FROM final
    GROUP BY state_name
  `;
  const [rows] = await db.sequelize.query(query);
  console.log(rows);
  process.exit(0);
}
run().catch(console.error);

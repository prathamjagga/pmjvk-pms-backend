const db = require('../models');

async function run() {
  const [res] = await db.sequelize.query(`
    SELECT
      COUNT(*) as unit_row_count,
      SUM(pud."noOfUnitsCompleted") as completed,
      SUM(pud."noOfUnitsWorkInProgress") as wip,
      SUM(pud."noOfUnitsNotStarted") as notstarted,
      SUM(pud."droppedUnit") as dropped
    FROM "projectUnitDetails" pud
    INNER JOIN pmjvk_uc_legacy leg ON leg.id = pud."pmjvkUcLegacyId"
    WHERE leg.ref_status_id = 1 AND leg.is_deleted = 0 AND leg.state_code = '33' AND pud."isDeleted" = 0
  `);
  console.log('Direct projectUnitDetails from legacy:', res[0]);
  process.exit(0);
}
run().catch(console.error);

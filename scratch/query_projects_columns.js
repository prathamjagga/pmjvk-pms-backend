const db = require('../models');

async function run() {
  const [columnsSum] = await db.sequelize.query(`
    SELECT 
      COUNT(*) as project_count,
      SUM("nUnits") as total_nUnits,
      SUM("unitsCompleted") as total_unitsCompleted,
      SUM("workInProgressUnits") as total_wip,
      SUM("unitsNotStarted") as total_notstarted,
      SUM("unitDropped") as total_dropped
    FROM projects 
    WHERE "stateId" = '1151d62640264d7' AND "refStatusId" = 1 AND "isDeleted" = 0
  `);
  console.log('Projects table column sums:', columnsSum[0]);

  const [detailsSum] = await db.sequelize.query(`
    SELECT
      COUNT(DISTINCT p."Id") as project_count,
      SUM(p."nUnits") as total_nUnits,
      SUM(pud."noOfUnitsCompleted") as details_completed,
      SUM(pud."noOfUnitsWorkInProgress") as details_wip,
      SUM(pud."noOfUnitsNotStarted") as details_notstarted,
      SUM(pud."droppedUnit") as details_dropped
    FROM projects p
    LEFT JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id" AND pud."isDeleted" = 0
    WHERE p."stateId" = '1151d62640264d7' AND p."refStatusId" = 1 AND p."isDeleted" = 0
  `);
  console.log('Project unit details sums:', detailsSum[0]);

  process.exit(0);
}
run().catch(console.error);

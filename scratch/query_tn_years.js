const db = require('../models');

async function run() {
  const [res] = await db.sequelize.query(`
    SELECT 
      p."stateId",
      p."stateName",
      fy.value as year_val,
      COUNT(*) as count,
      SUM("nUnits" - COALESCE("unitDropped", 0)) as effective_units
    FROM projects p
    LEFT JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
    WHERE p."stateId" = '1151d62640264d7' AND p."refStatusId" = 1 AND p."isDeleted" = 0
    GROUP BY p."stateId", p."stateName", fy.value
    ORDER BY year_val ASC
  `);
  console.log('Tamil Nadu projects by approval year:');
  console.log(res);
  process.exit(0);
}
run().catch(console.error);

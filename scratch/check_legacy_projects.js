const db = require('../models');

async function run() {
  const [res] = await db.sequelize.query(`
    SELECT
      p."Id" as project_id,
      p."projectName",
      p."stateName" as projects_stateName,
      p."stateId" as projects_stateId,
      ucl.id as legacy_id,
      ucl.state_name as legacy_stateName,
      ucl.state_code as legacy_stateCode
    FROM projects p
    INNER JOIN pmjvk_uc_legacy ucl ON ucl.id = p."legacyId"
    WHERE p."stateId" = '1151d62640264d7' 
      AND p."refStatusId" = 1 
      AND p."isDeleted" = 0
      AND p."stateName" IN ('TAMIL NADU', 'Tamil Nadu')
  `);
  console.log('Projects with stateName TAMIL NADU / Tamil Nadu:');
  console.log(res);
  process.exit(0);
}
run().catch(console.error);

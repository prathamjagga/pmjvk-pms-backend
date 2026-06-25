const db = require('../models');
async function run() {
  const [res] = await db.sequelize.query(`
    SELECT 
      SUM(units_number) as total, 
      SUM(units_completed) as completed, 
      SUM(work_in_progress_units) as wip, 
      SUM(units_not_started) as notstarted, 
      SUM(unit_dropped) as dropped 
    FROM pmjvk_uc_legacy 
    WHERE ref_status_id = 1 AND is_deleted = 0 AND state_code = '33'
  `);
  console.log('Legacy table counts for state_code 33:', res[0]);
  process.exit(0);
}
run().catch(console.error);

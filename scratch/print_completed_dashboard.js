const service = require('../services/dashboardService');

async function run() {
  const result = await service.getPmjvkDashboard({ isMsdp: 'all', status: 'Completed' });
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

run().catch(console.error);

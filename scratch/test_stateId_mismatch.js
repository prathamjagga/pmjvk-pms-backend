const db = require('../models');
const service = require('../services/dashboardService');

async function run() {
  console.log('Fetching without stateId...');
  const all = await service.getPmjvkStatewiseStatusCounts({ isMsdp: 'all' });
  const tn_all = all.stateWise.filter(s => s.stateName.toLowerCase().includes('tamil'));
  console.log('All states - Tamil entries:');
  console.log(JSON.stringify(tn_all, null, 2));
  console.log('All states - overall projects:', all.overall.totalProjects);

  console.log('\nFetching with stateId=6e1368129c0f401 (TAMIL NADU)...');
  const filtered1 = await service.getPmjvkStatewiseStatusCounts({ isMsdp: 'all', stateId: '6e1368129c0f401' });
  console.log('Filtered 1 - stateWise keys:', filtered1.stateWise.map(s => `${s.stateName} (${s.stateId}): ${s.totalProjects}`));
  console.log('Filtered 1 - overall projects:', filtered1.overall.totalProjects);

  console.log('\nFetching with stateId=1151d62640264d7 (Tamilnadu)...');
  const filtered2 = await service.getPmjvkStatewiseStatusCounts({ isMsdp: 'all', stateId: '1151d62640264d7' });
  console.log('Filtered 2 - stateWise keys:', filtered2.stateWise.map(s => `${s.stateName} (${s.stateId}): ${s.totalProjects}`));
  console.log('Filtered 2 - overall projects:', filtered2.overall.totalProjects);

  process.exit(0);
}
run().catch(err => {
  console.error(err);
  process.exit(1);
});

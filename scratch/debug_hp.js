const db = require('../models');

// Copied helper from dashboardService.js
const getSimilarStateIds = async (stateId) => {
  if (!stateId) return [];
  const state = await db.states.findByPk(stateId);
  if (!state) return [stateId];

  const originalName = state.name.toLowerCase().trim();
  const words = originalName.replace(/&/g, 'and').split(/[\s_-]+/).filter(w => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'islands');

  if (words.length === 0) return [stateId];

  const allStates = await db.states.findAll({ attributes: ['Id', 'name'], raw: true });

  const matchedIds = allStates.filter(s => {
    const sName = s.name.toLowerCase();
    const sWords = sName.replace(/&/g, 'and').split(/[\s_-]+/).filter(w => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'islands');
    return words.some(word => sName.includes(word)) || sWords.some(w => originalName.includes(w));
  }).map(s => s.Id);

  return matchedIds.length > 0 ? matchedIds : [stateId];
};

const getSimilarDistrictIds = async (districtId) => {
  if (!districtId) return [];
  const district = await db.districts.findByPk(districtId);
  if (!district) return [districtId];

  const originalName = district.name.toLowerCase().trim();
  const words = originalName.replace(/&/g, 'and').split(/[\s_-]+/).filter(w => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'islands');

  if (words.length === 0) return [districtId];

  const allDistricts = await db.districts.findAll({ attributes: ['Id', 'name'], raw: true });

  const matchedIds = allDistricts.filter(d => {
    const dName = d.name.toLowerCase();
    const dWords = dName.replace(/&/g, 'and').split(/[\s_-]+/).filter(w => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'islands');
    return words.some(word => dName.includes(word)) || dWords.some(w => originalName.includes(w));
  }).map(d => d.Id);

  return matchedIds.length > 0 ? matchedIds : [districtId];
};

const buildPmjvkOrmFilters = async (filters = {}) => {
  const { stateId, districtId, year, yearUpTo, yearFrom } = filters;
  const projectWhere = {
    refStatusId: 1,
    isDeleted: 0
  };

  if (stateId) {
    if (stateId === '1151d62640264d7' || stateId === '6e1368129c0f401') {
      projectWhere.stateId = '1151d62640264d7';
      projectWhere.stateName = 'Tamilnadu';
    } else {
      const similarIds = await getSimilarStateIds(stateId);
      if (similarIds.includes('1151d62640264d7') || similarIds.includes('6e1368129c0f401')) {
        projectWhere.stateId = '1151d62640264d7';
        projectWhere.stateName = 'Tamilnadu';
      } else {
        if (similarIds.length > 1) {
          projectWhere.stateId = { [db.Sequelize.Op.in]: similarIds };
        } else {
          projectWhere.stateId = stateId;
        }
      }
    }
  }
  if (districtId) {
    const similarIds = await getSimilarDistrictIds(districtId);
    if (similarIds.length > 1) {
      projectWhere.districtId = { [db.Sequelize.Op.in]: similarIds };
    } else {
      projectWhere.districtId = districtId;
    }
  }

  return projectWhere;
};

const getPmjvkBaseStatsData = async (filters = {}, options = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);

  const projects = await db.projects.findAll({
    attributes: [
      "Id", "nUnits", "stateId", "districtId", "yearApproval", "sectorId",
      "projectName", "legacyId", "msdpItemsName", "refSubItemsName",
      "pqProjectTypeId", "blockTownName", "districtName", "stateName"
    ],
    where: projectWhere,
    raw: true,
  });

  return projects;
};

async function run() {
  // Check unfiltered projects
  console.log('--- Unfiltered projects count ---');
  const allProjects = await getPmjvkBaseStatsData({ isMsdp: 'all' });
  console.log('Total returned:', allProjects.length);
  const hp_projects = allProjects.filter(p => p.stateId === '6ec68c5bcef94d2');
  console.log('HP projects in unfiltered result:', hp_projects.length);
  if (hp_projects.length > 0) {
    console.log('Sample HP project:', hp_projects[0]);
  }

  // Check filtered projects for HP
  console.log('\n--- HP filtered projects count ---');
  const hpFiltered = await getPmjvkBaseStatsData({ isMsdp: 'all', stateId: '6ec68c5bcef94d2' });
  console.log('HP filtered returned count:', hpFiltered.length);
  if (hpFiltered.length > 0) {
    console.log('Sample HP filtered project:', hpFiltered[0]);
  }

  process.exit(0);
}

run().catch(console.error);

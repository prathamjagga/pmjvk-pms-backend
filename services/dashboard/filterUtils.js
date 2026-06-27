const db = require("../../models");

const STATE_STOP_WORDS = new Set(['and', 'the', 'islands', 'island', 'pradesh', 'territory', 'union', 'state']);

const DISTRICT_STOP_WORDS = new Set([
  'and', 'the', 'islands', 'island', 'district', 'dist', 'distt',
  'north', 'south', 'east', 'west', 'central', 'rural', 'urban', 'new', 'old',
  'middle', 'upper', 'lower', 'valley', 'hills', 'hill', 'of', 'in'
]);

const hasFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const parseIsMsdp = (isMsdp) => {
  if (!hasFilterValue(isMsdp)) return null;
  const val = String(isMsdp).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  if (val === "all") return "all";
  return null;
};

const parseIsNigrani = (isNigrani) => {
  if (!hasFilterValue(isNigrani)) return null;
  const val = String(isNigrani).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  return null;
};

const getSimilarStateIds = async (stateId) => {
  if (!stateId) return [];
  const state = await db.states.findByPk(stateId);
  if (!state) return [stateId];

  const originalName = state.name.toLowerCase().trim();
  const words = originalName.replace(/&/g, 'and').split(/[\s_-]+/)
    .filter(w => w.length > 2 && !STATE_STOP_WORDS.has(w));

  if (words.length === 0) return [stateId];

  const allStates = await db.states.findAll({ attributes: ['Id', 'name'], raw: true });

  const matchedIds = allStates.filter(s => {
    const sName = s.name.toLowerCase();
    const sWords = sName.replace(/&/g, 'and').split(/[\s_-]+/)
      .filter(w => w.length > 2 && !STATE_STOP_WORDS.has(w));
    return words.some(word => sName.includes(word)) || sWords.some(w => originalName.includes(w));
  }).map(s => s.Id);

  return matchedIds.length > 0 ? matchedIds : [stateId];
};

const getSimilarDistrictIds = async (districtId) => {
  if (!districtId) return [];
  const district = await db.districts.findByPk(districtId);
  if (!district) return [districtId];

  const originalName = district.name.toLowerCase().trim();
  const words = originalName.replace(/&/g, 'and').split(/[\s_-]+/)
    .filter(w => w.length > 2 && !DISTRICT_STOP_WORDS.has(w));

  if (words.length === 0) return [districtId];

  const allDistricts = await db.districts.findAll({ attributes: ['Id', 'name'], raw: true });

  const matchedIds = allDistricts.filter(d => {
    const dName = d.name.toLowerCase();
    const dWords = dName.replace(/&/g, 'and').split(/[\s_-]+/)
      .filter(w => w.length > 2 && !DISTRICT_STOP_WORDS.has(w));
    return words.some(word => dName.includes(word)) || dWords.some(w => originalName.includes(w));
  }).map(d => d.Id);

  return matchedIds.length > 0 ? matchedIds : [districtId];
};

const buildPmjvkOrmFilters = async (filters = {}) => {
  const { stateId, districtId, year, yearUpTo, yearFrom } = filters;

  const projectWhere = {
     [db.Sequelize.Op.and]: [
      db.sequelize.literal(
        `("projects"."isDeleted" IS NULL OR "projects"."isDeleted" = '0')`
      )
    ]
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

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year }
        ]
      }
    });
    if (fy) {
      projectWhere.yearApproval = fy.Id;
    } else {
      projectWhere.yearApproval = year;
    }
  } else {
    const yearConds = [];
    if (yearFrom) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.gte]: yearFrom } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearUpTo) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.lte]: yearUpTo } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearConds.length > 0) {
      if (yearConds.length === 1) {
        Object.assign(projectWhere, yearConds[0]);
      } else {
        projectWhere[db.Sequelize.Op.and] = yearConds;
      }
    }
  }

  return projectWhere;
};

const getApprovedRefStatusInclude = () => ({
  model: db.refStatuses,
  as: "refStatus",
  attributes: [],
  required: true,
  where: { name: "APPROVED" },
});

const addLegacyYearFilter = (filters, isMsdp) => {
  if (isMsdp === true) return { ...filters, yearUpTo: "2017-18", yearFrom: undefined };
  if (isMsdp === false) return { ...filters, yearFrom: "2018-19", yearUpTo: undefined };
  return filters; // "all" — no year filter
};

module.exports = {
  STATE_STOP_WORDS,
  DISTRICT_STOP_WORDS,
  hasFilterValue,
  parseIsMsdp,
  parseIsNigrani,
  getSimilarStateIds,
  getSimilarDistrictIds,
  buildPmjvkOrmFilters,
  addLegacyYearFilter,
  getApprovedRefStatusInclude,
};

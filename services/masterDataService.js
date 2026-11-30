const db = require("../models");
const redisService = require("../utils/redisService");
const { EXCLUDED_VALID_STATE_NAMES } = require("../utils/stateConstants");

const getAllSectors = async (includeAll = false) => {
  const options = {
    order: [["order", "ASC"]],
  };
  if (!includeAll) {
    options.where = { status: "1" };
  }
  return db.sectors.findAll(options);
};

const getAllProjectSchemes = async () => {
  const result = await db.projectSchemes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllProjectTypes = async (sectorId) => {
  const where = {};
  if (sectorId && String(sectorId).trim() !== "") {
    where.sectorId = String(sectorId).trim();
  }
  return await db.projectTypes.findAll({
    where,
    order: [["name", "ASC"]],
  });
};

const getAllProjectSubTypes = async (projectTypeId) => {
  return await db.projectSubTypes.findAll({
    where: { projectTypeId },
    order: [["name", "ASC"]],
  });
};

const getAllPromoterTypes = async () => {
  const result = await db.promoterTypes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllTenderTypes = async () => {
  const result = await db.tenderTypes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllTenderStatuses = async () => {
  const result = await db.tenderStatuses.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllAreaTypes = async () => {
  return await db.areaTypes.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllStates = async () => {
  return await db.states.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllValidStates = async () => {
  return await db.states.findAll({
    where: {
      name: { [db.Sequelize.Op.notIn]: EXCLUDED_VALID_STATE_NAMES },
    },
    order: [["name", "ASC"]],
  });
};

const updateStatePmjvkDetails = async (stateId, body) => {
  const state = await db.states.findOne({ where: { Id: stateId } });
  if (!state) return null;

  const allowed = ["stateCategory", "pmjvkSharingRatio", "pmjvkSparshSharingRatio", "pmjvkSlsCode", "pmjvkBankName", "pmjvkBankAccount", "pmjvkIfscCode"];
  const updates = {};
  for (const key of allowed) {
    if (body[key] !== undefined) updates[key] = body[key];
  }
  await state.update(updates);
  return getStatePmjvkDetails(stateId);
};

const getStatePmjvkDetails = async (stateId) => {
  const state = await db.states.findOne({
    where: { Id: stateId },
    attributes: [
      "Id", "name", "stateCode", "stateCategory",
      "pmjvkSharingRatio", "pmjvkSparshSharingRatio", "pmjvkSlsCode",
      "pmjvkBankName", "pmjvkBankAccount", "pmjvkIfscCode",
    ],
  });
  if (!state) return null;

  // Derive sharing ratio from stateCategory if not explicitly set
  const categoryRatioMap = {
    general: "60:40",
    special_category: "90:10",
    ut_with_legislature: "90:10",
    ut_without_legislature: "100:0",
  };
  const sharingRatio =
    state.pmjvkSharingRatio ||
    (state.stateCategory ? categoryRatioMap[state.stateCategory] : null) ||
    "60:40";

  return {
    Id: state.Id,
    name: state.name,
    stateCode: state.stateCode,
    stateCategory: state.stateCategory,
    sharingRatio,
    sparshSharingRatio: state.pmjvkSparshSharingRatio || null,
    slsCode: state.pmjvkSlsCode || null,
    bankName: state.pmjvkBankName || "Reserve Bank of India",
    bankAccount: state.pmjvkBankAccount || null,
    ifscCode: state.pmjvkIfscCode || null,
  };
};

const getAllDistricts = async (stateId) => {
  const where = {};
  if (stateId && String(stateId).trim() !== "") {
    where.stateId = String(stateId).trim();
  }
  return await db.districts.findAll({
    where,
    order: [["name", "ASC"]],
  });
};

const getAllBlocks = async () => {
  return await db.blocks.findAll({
    order: [["name", "ASC"]],
  });
};

const getProgramLocations = async (programs, { stateId, districtId } = {}) => {
  const districtFlags = programs
    .filter((program) => program !== "ABP")
    .map((program) => (program === "ADP" ? "isADP" : "isPMDDKY"));

  const blockQuery = {
    where: { isABP: 1 },
    order: [["name", "ASC"]],
  };
  if (stateId || districtId) {
    blockQuery.include = [
      {
        model: db.districts,
        as: "district",
        attributes: [],
        required: true,
        where: {
          ...(stateId ? { stateId } : {}),
          ...(districtId ? { Id: districtId } : {}),
        },
      },
    ];
  }

  const districtWhere = {
    [db.Sequelize.Op.or]: districtFlags.map((flag) => ({ [flag]: 1 })),
    ...(stateId ? { stateId } : {}),
    ...(districtId ? { Id: districtId } : {}),
  };

  const [blocks, districts] = await Promise.all([
    programs.includes("ABP")
      ? db.blocks.findAll(blockQuery)
      : [],
    districtFlags.length
      ? db.districts.findAll({
          where: districtWhere,
          order: [["name", "ASC"]],
        })
      : [],
  ]);

  return {
    programs,
    counts: {
      blocks: blocks.length,
      districts: districts.length,
    },
    blocks,
    districts,
  };
};

const getAllFinancialYears = async () => {
  return await db.financialYears.findAll({
    order: [["startYear", "DESC"]],
  });
};

const getAllOrganizationTypes = async () => {
  return await db.organizationTypes.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllLineMinisteries = async () => {
  return await db.lineMinisteries.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllLandAreaUnits = async () => {
  return await db.landAreaUnits.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllRoles = async () => {
  return await db.roles.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllCgos = async () => {
  return db.cgos.findAll({
    attributes: ["Id", "name"],
    order: [["name", "ASC"]],
  });
};

const getAllPqProjectTypes = async () => {
  return await db.pqProjectTypes.findAll({
    where: {
      [db.Sequelize.Op.or]: [{ isDeleted: null }, { isDeleted: false }],
    },
    order: [["name", "ASC"]],
  });
};

const getAllMajorInitiativeTypes = async () => {
  return db.majorInitiativeTypes.findAll({
    attributes: ["Id", "name"],
    order: [["name", "ASC"]],
  });
};

const withMasterDataCaching = (fn, name) => {
  return async (...args) => {
    const keyParts = args.map(arg => arg ?? "").join(":");
    const cacheKey = `pms:master:${name}${keyParts ? ":" + keyParts : ""}`;
    
    const cached = await redisService.get(cacheKey);
    if (cached) return cached;

    const result = await fn(...args);
    await redisService.set(cacheKey, result, 3600); // 1 hour TTL
    return result;
  };
};

module.exports = {
  getAllSectors: withMasterDataCaching(getAllSectors, "sectors"),
  getAllProjectSchemes: withMasterDataCaching(getAllProjectSchemes, "project_schemes"),
  getAllProjectTypes: withMasterDataCaching(getAllProjectTypes, "project_types"),
  getAllProjectSubTypes: withMasterDataCaching(getAllProjectSubTypes, "project_sub_types"),
  getAllPromoterTypes: withMasterDataCaching(getAllPromoterTypes, "promoter_types"),
  getAllTenderTypes: withMasterDataCaching(getAllTenderTypes, "tender_types"),
  getAllTenderStatuses: withMasterDataCaching(getAllTenderStatuses, "tender_statuses"),
  getAllAreaTypes: withMasterDataCaching(getAllAreaTypes, "area_types"),
  getAllStates: withMasterDataCaching(getAllStates, "states"),
  getAllValidStates: withMasterDataCaching(getAllValidStates, "valid_states"),
  getAllDistricts: withMasterDataCaching(getAllDistricts, "districts"),
  getAllBlocks: withMasterDataCaching(getAllBlocks, "blocks"),
  getProgramLocations,
  getAllFinancialYears: withMasterDataCaching(getAllFinancialYears, "financial_years_v2"),
  getAllOrganizationTypes: withMasterDataCaching(getAllOrganizationTypes, "organization_types"),
  getAllLineMinisteries: withMasterDataCaching(getAllLineMinisteries, "line_ministries"),
  getAllLandAreaUnits: withMasterDataCaching(getAllLandAreaUnits, "land_area_units"),
  getAllRoles: withMasterDataCaching(getAllRoles, "roles"),
  getAllCgos: withMasterDataCaching(getAllCgos, "cgos"),
  getAllCGOs: withMasterDataCaching(getAllCgos, "cgos"),
  getAllPqProjectTypes: withMasterDataCaching(getAllPqProjectTypes, "pq_project_types"),
  getAllMajorInitiativeTypes: withMasterDataCaching(
    getAllMajorInitiativeTypes,
    "major_initiative_types"
  ),
  getStatePmjvkDetails,
  updateStatePmjvkDetails,
};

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

const getProgramLocationHierarchy = async (
  programs,
  { stateId, districtId, pagination = false, page = 1, limit = 10 } = {}
) => {
  const districtFlags = programs
    .filter((program) => program !== "ABP")
    .map((program) => (program === "ADP" ? "isADP" : "isPMDDKY"));
  const districtFilter = {
    ...(stateId ? { stateId } : {}),
    ...(districtId ? { Id: districtId } : {}),
  };
  const districtInclude = {
    model: db.districts,
    as: "district",
    attributes: ["Id", "name", "stateId", "isADP", "isPMDDKY", "isCPO"],
    required: true,
    where: districtFilter,
    include: [
      {
        model: db.states,
        as: "state",
        attributes: ["Id", "name"],
        required: true,
      },
    ],
  };

  const [flaggedDistricts, abpBlocks] = await Promise.all([
    districtFlags.length
      ? db.districts.findAll({
          where: {
            [db.Sequelize.Op.or]: districtFlags.map((flag) => ({ [flag]: 1 })),
            ...districtFilter,
          },
          attributes: ["Id", "name", "stateId", "isADP", "isPMDDKY", "isCPO"],
          include: [
            {
              model: db.states,
              as: "state",
              attributes: ["Id", "name"],
              required: true,
            },
          ],
          order: [["name", "ASC"]],
        })
      : [],
    programs.includes("ABP")
      ? db.blocks.findAll({
          where: { isABP: 1 },
          include: [districtInclude],
          order: [["name", "ASC"]],
        })
      : [],
  ]);

  const districtsById = new Map();
  for (const district of flaggedDistricts) {
    districtsById.set(String(district.Id), district);
  }
  for (const block of abpBlocks) {
    const district = block.district;
    districtsById.set(String(district.Id), district);
  }

  const selectedDistrictIds = [...districtsById.keys()];
  const flaggedDistrictIds = [
    ...new Set(flaggedDistricts.map((district) => String(district.Id))),
  ];
  const [districtBlocks, allBlocksInScope, states] = await Promise.all([
    districtFlags.length && flaggedDistrictIds.length
      ? db.blocks.findAll({
          where: {
            districtId: { [db.Sequelize.Op.in]: flaggedDistrictIds },
          },
          order: [["name", "ASC"]],
        })
      : [],
    selectedDistrictIds.length
      ? db.blocks.findAll({
          where: {
            districtId: { [db.Sequelize.Op.in]: selectedDistrictIds },
          },
          attributes: ["Id", "districtId"],
          order: [["name", "ASC"]],
        })
      : [],
    db.states.findAll({
      attributes: ["Id", "name"],
      order: [["name", "ASC"]],
    }),
  ]);

  const blocksById = new Map();
  for (const block of districtBlocks) {
    blocksById.set(String(block.Id), block);
  }
  for (const block of abpBlocks) {
    blocksById.set(String(block.Id), block);
  }

  const blocksByDistrictId = new Map();
  for (const block of blocksById.values()) {
    const key = String(block.districtId);
    if (!blocksByDistrictId.has(key)) blocksByDistrictId.set(key, []);
    blocksByDistrictId.get(key).push(block);
  }

  const totalBlocksByDistrictId = new Map();
  for (const block of allBlocksInScope) {
    const key = String(block.districtId);
    totalBlocksByDistrictId.set(
      key,
      (totalBlocksByDistrictId.get(key) || 0) + 1
    );
  }

  const districts = [...districtsById.values()]
    .map((district) => {
      const districtBlocksForProgram =
        blocksByDistrictId.get(String(district.Id)) || [];
      return {
        Id: district.Id,
        name: district.name,
        stateId: district.stateId,
        stateName: district.state?.name || null,
        isCPO: district.isCPO ?? false,
        counts: {
          blocks: districtBlocksForProgram.length,
          totalBlocks:
            totalBlocksByDistrictId.get(String(district.Id)) || 0,
        },
        blocks: districtBlocksForProgram.map((block) => {
          const blockData = block.get({ plain: true });
          delete blockData.totalMinorityPopulation;
          delete blockData.totalMinorityPercentage;
          delete blockData.muslimsPopulation;
          delete blockData.christiansPopulation;
          delete blockData.sikhsPopulation;
          delete blockData.buddhistsPopulation;
          delete blockData.jainsPopulation;

          if (districtFlags.length) {
            const blockDistrict = districtsById.get(String(block.districtId));
            blockData.isADP = blockDistrict?.isADP ?? null;
            blockData.isPMDDKY = blockDistrict?.isPMDDKY ?? null;
          }

          return blockData;
        }),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const districtsByStateId = new Map();
  for (const district of districts) {
    const key = String(district.stateId);
    if (!districtsByStateId.has(key)) districtsByStateId.set(key, []);
    districtsByStateId.get(key).push(district);
  }

  const stateSummaries = states
    .filter((state) => districtsByStateId.has(String(state.Id)))
    .map((state) => {
      const stateDistricts = districtsByStateId.get(String(state.Id));
      return {
        Id: state.Id,
        name: state.name,
        counts: {
          districts: stateDistricts.length,
          blocks: stateDistricts.reduce(
            (total, district) => total + district.counts.blocks,
            0
          ),
        },
      };
    });

  const programCounts = {};
  for (const program of programs) {
    if (program === "ABP") {
      const abpDistrictsById = new Map(
        abpBlocks.map((block) => [String(block.district.Id), block.district])
      );
      programCounts.ABP = {
        states: new Set(
          [...abpDistrictsById.values()].map((district) =>
            String(district.stateId)
          )
        ).size,
        districts: abpDistrictsById.size,
        blocks: new Set(abpBlocks.map((block) => String(block.Id))).size,
      };
      continue;
    }

    const flag = program === "ADP" ? "isADP" : "isPMDDKY";
    const programDistricts = flaggedDistricts.filter(
      (district) => Number(district[flag]) === 1
    );
    const programDistrictIds = new Set(
      programDistricts.map((district) => String(district.Id))
    );
    programCounts[program] = {
      states: new Set(
        programDistricts.map((district) => String(district.stateId))
      ).size,
      districts: programDistrictIds.size,
      blocks: [...programDistrictIds].reduce(
        (total, id) => total + (blocksByDistrictId.get(id) || []).length,
        0
      ),
    };
  }

  const stateTree = stateSummaries.map((state) => ({
    ...state,
    districts: districtsByStateId.get(String(state.Id)) || [],
  }));
  const selectedState = stateId
    ? stateTree.find((state) => String(state.Id) === String(stateId))
    : null;
  const selectedDistrict = districtId
    ? districts.find((district) => String(district.Id) === String(districtId))
    : null;
  const selectedStateTree = districtId
    ? stateTree
        .map((state) => ({
          ...state,
          districts: state.districts.filter(
            (district) => String(district.Id) === String(districtId)
          ),
        }))
        .filter((state) => state.districts.length)
    : stateId
      ? selectedState
        ? [selectedState]
        : []
      : stateTree;
  const response = {
    programs,
    level: districtId ? "district" : stateId ? "state" : "india",
    counts: {
      states: selectedStateTree.length,
      districts: districts.length,
      blocks: blocksById.size,
    },
    programCounts,
    state: selectedStateTree,
  };

  let pageTotal;
  if (districtId) {
    pageTotal = selectedDistrict ? selectedDistrict.counts.blocks : 0;
    response.counts.totalBlocks = selectedDistrict
      ? selectedDistrict.counts.totalBlocks
      : 0;
    response.district = selectedDistrict
      ? {
          Id: selectedDistrict.Id,
          name: selectedDistrict.name,
          stateId: selectedDistrict.stateId,
          stateName: selectedDistrict.stateName,
          counts: selectedDistrict.counts,
        }
      : null;
    response.blocks = selectedDistrict ? selectedDistrict.blocks : [];
  } else if (stateId) {
    pageTotal = selectedState ? selectedState.districts.length : 0;
    response.districts = selectedState ? selectedState.districts : [];
  } else {
    pageTotal = stateTree.length;
  }

  if (pagination) {
    const offset = (page - 1) * limit;
    if (districtId) {
      response.blocks = response.blocks.slice(offset, offset + limit);
      if (response.district) {
        response.state = response.state.map((state) => ({
          ...state,
          districts: state.districts.map((district) => ({
            ...district,
            blocks: district.blocks.slice(offset, offset + limit),
          })),
        }));
      }
    } else if (stateId) {
      response.districts = response.districts.slice(offset, offset + limit);
      response.state = response.state.map((state) => ({
        ...state,
        districts: state.districts.slice(offset, offset + limit),
      }));
    } else {
      response.state = response.state.slice(offset, offset + limit);
    }

    response.pagination = {
      total: pageTotal,
      page,
      limit,
      totalPages: pageTotal > 0 ? Math.ceil(pageTotal / limit) : 0,
    };
  }

  return response;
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
  getAllDistricts: withMasterDataCaching(getAllDistricts, "districts:v2"),
  getAllBlocks: withMasterDataCaching(getAllBlocks, "blocks"),
  getProgramLocations,
  getProgramLocationHierarchy,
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

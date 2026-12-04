const masterDataService = require("../services/masterDataService");

const {
  resServerError,
  resFound,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const getAllSectors = async (req, res) => {
  try {
    const includeAll =
      req.query?.all === true ||
      req.query?.all === "true" ||
      req.query?.all === "1";
    const result = await masterDataService.getAllSectors(includeAll);
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjectSchemes = async (req, res) => {
  try {
    const result = await masterDataService.getAllProjectSchemes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjectTypes = async (req, res) => {
  try {
    const { sectorId } = req.query;
    const result = await masterDataService.getAllProjectTypes(sectorId);
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjectSubTypes = async (req, res) => {
  try {
    const { projectTypeId } = req.query;
    if (!projectTypeId || String(projectTypeId).trim() === "") {
      return resReqError(res, "projectTypeId is required");
    }
    const result = await masterDataService.getAllProjectSubTypes(
      String(projectTypeId).trim()
    );
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllPromoterTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllPromoterTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllTenderTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllTenderTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllTenderStatuses = async (req, res) => {
  try {
    const result = await masterDataService.getAllTenderStatuses();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllAreaTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllAreaTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllStates = async (req, res) => {
  try {
    const result = await masterDataService.getAllStates();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllValidStates = async (req, res) => {
  try {
    const result = await masterDataService.getAllValidStates();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getStatePmjvkDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await masterDataService.getStatePmjvkDetails(id);
    if (!result) return res.status(404).json({ message: "State not found" });
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const updateStatePmjvkDetails = async (req, res) => {
  try {
    const { id } = req.params;
    const result = await masterDataService.updateStatePmjvkDetails(id, req.body);
    if (!result) return res.status(404).json({ message: "State not found" });
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllDistricts = async (req, res) => {
  try {
    const { stateId } = req.query;
    const result = await masterDataService.getAllDistricts(stateId);
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllBlocks = async (req, res) => {
  try {
    const result = await masterDataService.getAllBlocks();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const parseProgramLocationRequest = (req, res) => {
  const rawPrograms = req.query.programs;
  const programValues = Array.isArray(rawPrograms)
    ? rawPrograms
    : typeof rawPrograms === "string"
      ? rawPrograms.split(",")
      : [];
  const programs = [
    ...new Set(
      programValues.map((program) => String(program).trim().toUpperCase())
    ),
  ];
  const allowedPrograms = ["ABP", "ADP", "PMDDKY"];
  const invalidPrograms = programs.filter(
    (program) => !allowedPrograms.includes(program)
  );

  if (!programs.length || programs.some((program) => !program)) {
    resReqError(
      res,
      "programs is required. Select ABP, ADP, and/or PMDDKY."
    );
    return null;
  }
  if (invalidPrograms.length) {
    resReqError(
      res,
      `Unsupported program(s): ${invalidPrograms.join(", ")}.`
    );
    return null;
  }

  const { stateId: rawStateId, districtId: rawDistrictId } = req.query;
  if (
    (rawStateId !== undefined &&
      (typeof rawStateId !== "string" || !rawStateId.trim())) ||
    (rawDistrictId !== undefined &&
      (typeof rawDistrictId !== "string" || !rawDistrictId.trim()))
  ) {
    resReqError(
      res,
      "stateId and districtId must each be a single non-empty value."
    );
    return null;
  }

  const rawPagination = req.query.pagination;
  if (
    rawPagination !== undefined &&
    !["true", "false", "1", "0"].includes(
      String(rawPagination).trim().toLowerCase()
    )
  ) {
    resReqError(res, "pagination must be true or false.");
    return null;
  }

  const parsePositiveInteger = (value, defaultValue, maximum) => {
    if (value === undefined) return defaultValue;
    const parsed = Number(value);
    if (
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      (maximum !== undefined && parsed > maximum)
    ) {
      return null;
    }
    return parsed;
  };
  const page = parsePositiveInteger(req.query.page, 1);
  const limit = parsePositiveInteger(req.query.limit, 10, 100);
  if (page === null || limit === null) {
    resReqError(res, "page must be a positive integer and limit must be between 1 and 100.");
    return null;
  }
  const paginationRequested =
    rawPagination === undefined
      ? req.query.page !== undefined || req.query.limit !== undefined
      : ["true", "1"].includes(String(rawPagination).trim().toLowerCase());

  return {
    programs,
    filters: {
      stateId: rawStateId?.trim(),
      districtId: rawDistrictId?.trim(),
      pagination: paginationRequested,
      page,
      limit,
    },
  };
};

const getProgramLocations = async (req, res) => {
  try {
    const parsedRequest = parseProgramLocationRequest(req, res);
    if (!parsedRequest) return;
    const result = await masterDataService.getProgramLocationHierarchy(
      parsedRequest.programs,
      parsedRequest.filters
    );
    if (result.pagination) {
      const { pagination, ...data } = result;
      return resPaginationDoc(res, data, pagination);
    }
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProgramLocationsFlat = async (req, res) => {
  try {
    const parsedRequest = parseProgramLocationRequest(req, res);
    if (!parsedRequest) return;
    const result = await masterDataService.getProgramLocations(
      parsedRequest.programs,
      parsedRequest.filters
    );
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProgramLocationHierarchy = getProgramLocations;

const getAllFinancialYears = async (req, res) => {
  try {
    const result = await masterDataService.getAllFinancialYears();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllOrganizationTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllOrganizationTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllLineMinisteries = async (req, res) => {
  try {
    const result = await masterDataService.getAllLineMinisteries();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllLandAreaUnits = async (req, res) => {
  try {
    const result = await masterDataService.getAllLandAreaUnits();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllRoles = async (req, res) => {
  try {
    const result = await masterDataService.getAllRoles();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllCgos = async (req, res) => {
  try {
    const result = await masterDataService.getAllCgos();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllPqProjectTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllPqProjectTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllMajorInitiativeTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllMajorInitiativeTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getAllSectors,
  getAllProjectSchemes,
  getAllProjectTypes,
  getAllProjectSubTypes,
  getAllPromoterTypes,
  getAllTenderTypes,
  getAllTenderStatuses,
  getAllAreaTypes,
  getAllStates,
  getAllValidStates,
  getStatePmjvkDetails,
  updateStatePmjvkDetails,
  getAllDistricts,
  getAllBlocks,
  getProgramLocations,
  getProgramLocationsFlat,
  getProgramLocationHierarchy,
  getAllFinancialYears,
  getAllOrganizationTypes,
  getAllLineMinisteries,
  getAllLandAreaUnits,
  getAllRoles,
  getAllCgos,
  getAllCGOs: getAllCgos,
  getAllPqProjectTypes,
  getAllMajorInitiativeTypes,
};

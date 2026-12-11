const dashboardService = require("../services/dashboardService");
const dmwoService = require("../services/dmwoService");
const { startNigraniGeotagSync, getNigraniGeotagSyncStatus, startNigraniAttachmentBackfill, getBackfillStatus } = require("../services/nigraniGeotagSyncService");
const { resFound, resServerError, resReqError, resNotFound } = require("../utils/response");
const { mergeCpoDashboardFilters } = require("../middlewares/cpoDashboardScope");
const {
  parseNigraniNestedExcelMode,
  buildNigraniNestedGeotaggedExcel,
} = require("../utils/nigraniGeotaggedNestedExport");
const { streamNigraniDashboardUnitsExport } = require("../utils/nigraniProjectUnitsExport");
const { parseIsNigrani } = require("../services/dashboard/filterUtils");

const sendExportResponse = (res, result) => {
  res.setHeader("Content-Type", result.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${result.fileName}"`
  );
  return res.send(result.buffer);
};

const getPmjvkQueryFilters = (query) => {
  const {
    stateId,
    districtId,
    blockId,
    sectorId,
    year,
    status,
    aspirationalBlock,
    isMsdp,
    isTrue,
    isNigrani,
    minCost,
    maxCost,
    minUnitCost,
    excludeCgoProjects,
    excludeUtProjects,
    excludeToBeDroppedUnits,
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned,
    isFunctional,
    organization,
    minApprovalYear,
    maxApprovalYear,
    minFirstImageUploadDate,
    maxFirstImageUploadDate,
    minFirstVideoUploadDate,
    maxFirstVideoUploadDate,
  } = query;
  const rawFocusPrograms = query.focusAreas ?? query.focusArea ?? query.programs;
  const focusPrograms = rawFocusPrograms === undefined || rawFocusPrograms === null || String(rawFocusPrograms).trim() === ""
    ? []
    : (Array.isArray(rawFocusPrograms) ? rawFocusPrograms : [rawFocusPrograms])
      .flatMap((value) => String(value).split(","))
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean);
  const supportedFocusPrograms = new Set(["ABP", "ADP", "PMDDKY"]);
  const unsupportedFocusPrograms = focusPrograms.filter((program) => !supportedFocusPrograms.has(program));
  if (unsupportedFocusPrograms.length) {
    const error = new Error(`Unsupported focus area: ${unsupportedFocusPrograms.join(", ")}`);
    error.statusCode = 400;
    throw error;
  }

  // Use isMsdp if provided; otherwise, fallback to isTrue
  const resolvedIsMsdp = (isMsdp !== undefined && isMsdp !== null && String(isMsdp).trim() !== "")
    ? isMsdp
    : isTrue;

  return {
    stateId,
    districtId,
    blockId,
    sectorId,
    year,
    status,
    aspirationalBlock,
    focusPrograms: [...new Set(focusPrograms)],
    isMsdp: resolvedIsMsdp,
    isNigrani,
    minCost,
    maxCost,
    minUnitCost,
    excludeCgoProjects,
    excludeUtProjects,
    excludeToBeDroppedUnits,
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned,
    isFunctional,
    organization,
    minApprovalYear,
    maxApprovalYear,
    minFirstImageUploadDate,
    maxFirstImageUploadDate,
    minFirstVideoUploadDate,
    maxFirstVideoUploadDate,
  };
};

const getRequestPmjvkQueryFilters = (req) =>
  mergeCpoDashboardFilters(
    getPmjvkQueryFilters(req.query),
    req.cpoDashboardScope
  );

const getDashboard = async (req, res) => {
  try {
    // const userId = req.user?.userId;
    // if (!userId) return resReqError(res, "User not authenticated");

    const data = await dashboardService.getDashboard();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getFinancialSummary = async (req, res) => {
  try {
    const data = await dashboardService.getFinancialSummary();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectTypeStateSummary = async (req, res) => {
  try {
    const data = await dashboardService.getProjectTypeStateSummary();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getHomepageData = async (req, res) => {
  try {
    const data = await dashboardService.getHomepageData();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkDashboard = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDashboard(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDashboardSectorWise = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDashboardSectorWise(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDashboardProjectUnitsPaginated = async (req, res) => {
  try {
    const filters = getRequestPmjvkQueryFilters(req);
    const isExport = String(req.query.export || "").toLowerCase() === "true";
    if (isExport && parseIsNigrani(filters.isNigrani) === true) {
      // Streamed in batches: building the whole file in memory ran the pod out of heap
      await streamNigraniDashboardUnitsExport(res, (onBatch) =>
        dashboardService.forEachNigraniExportUnitBatch({ ...filters, export: "true" }, onBatch)
      );
      return undefined;
    }
    const data =
      await dashboardService.getPmjvkDashboardProjectUnitsPaginated(filters);
    return resFound(res, data);
  } catch (error) {
    if (res.headersSent) {
      // Failed part-way through a streamed export: the file can't be turned into an error
      // response any more, so cut the connection and the download shows as failed
      console.error("Nigrani units export failed mid-stream:", error);
      return res.destroy(error);
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseStatusCounts(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDistrictwiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDistrictwiseStatusCounts(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseAspirationalBlockCounts = async (req, res) => {
  try {
    const data =
      await dashboardService.getPmjvkStatewiseAspirationalBlockCounts(
        getRequestPmjvkQueryFilters(req)
      );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkYearwiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkYearwiseStatusCounts(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseGeotaggedBreakdown = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseGeotaggedBreakdown(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkStateDistrictBlockwiseGeotaggedBreakdown = async (req, res) => {
  try {
    const excelMode = parseNigraniNestedExcelMode(req.query.excel);
    const filters = getRequestPmjvkQueryFilters(req);
    const data =
      await dashboardService.getPmjvkStateDistrictBlockwiseGeotaggedBreakdown(
        filters
      );
    if (excelMode) {
      const exportResult = await buildNigraniNestedGeotaggedExcel(
        data,
        excelMode,
        filters
      );
      return sendExportResponse(res, exportResult);
    }
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDistrictwiseGeotaggedBreakdown = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDistrictwiseGeotaggedBreakdown(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkYearwiseUcStatus = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkYearwiseUcStatus(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

// ?approvalYear=2008-09&status=Completed&projectId=&page=1&size=10 plus the summary's filters
const getPmjvkYearwiseStatusProjects = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkYearwiseStatusProjects({
      ...getRequestPmjvkQueryFilters(req),
      approvalYear: req.query.approvalYear,
      projectId: req.query.projectId,
    });
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

// ?projectId=BRHL20090019&status=Completed
const getPmjvkProjectStatusUnits = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkProjectStatusUnits({
      ...getRequestPmjvkQueryFilters(req),
      projectId: req.query.projectId,
      status: req.query.status,
    });
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDashboardSummary = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDashboardSummary(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const syncNigraniGeotag = async (req, res) => {
  try {
    const data = startNigraniGeotagSync();
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 409) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getNigraniGeotagSyncStatusHandler = async (req, res) => {
  try {
    return resFound(res, getNigraniGeotagSyncStatus());
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkDashboardMotherSanction = async (req, res) => {
  try {
    const { stateId, yearId } = req.query;
    const data = await dashboardService.getPmjvkDashboardMotherSanction(
      mergeCpoDashboardFilters(
        { stateId, yearId },
        req.cpoDashboardScope
      )
    );
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPfmsDataAggregates = async (req, res) => {
  try {
    const data = await dashboardService.getPfmsDataAggregates(
      getRequestPmjvkQueryFilters(req)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getDmwoDashboard = async (req, res) => {
  try {
    const data = await dmwoService.getDmwoDashboard();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
  getPmjvkDashboard,
  getPmjvkDashboardSectorWise,
  getPmjvkDashboardProjectUnitsPaginated,
  getPmjvkStatewiseStatusCounts,
  getPmjvkDistrictwiseStatusCounts,
  getPmjvkYearwiseStatusCounts,
  getPmjvkStatewiseAspirationalBlockCounts,
  getPmjvkStatewiseGeotaggedBreakdown,
  getPmjvkStateDistrictBlockwiseGeotaggedBreakdown,
  getPmjvkDistrictwiseGeotaggedBreakdown,
  getPmjvkYearwiseUcStatus,
  getPmjvkDashboardMotherSanction,
  getPfmsDataAggregates,
  getPmjvkDashboardSummary,
  getDmwoDashboard,
  getPmjvkYearwiseStatusProjects,
  getPmjvkProjectStatusUnits,
  syncNigraniGeotag,
  getNigraniGeotagSyncStatusHandler,
  startBackfillNigraniAttachments: async (req, res) => {
    try {
      const data = startNigraniAttachmentBackfill();
      return resFound(res, data);
    } catch (error) {
      if (error.statusCode === 409) return resReqError(res, error.message);
      return resServerError(res, error);
    }
  },
  getBackfillNigraniAttachmentsStatus: async (req, res) => {
    try {
      return resFound(res, getBackfillStatus());
    } catch (error) {
      return resServerError(res, error);
    }
  },
};

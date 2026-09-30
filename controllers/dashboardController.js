const dashboardService = require("../services/dashboardService");
const { startNigraniGeotagSync, getNigraniGeotagSyncStatus, startNigraniAttachmentBackfill, getBackfillStatus } = require("../services/nigraniGeotagSyncService");
const { resFound, resServerError, resReqError } = require("../utils/response");
const {
  parseNigraniNestedExcelMode,
  buildNigraniNestedGeotaggedExcel,
} = require("../utils/nigraniGeotaggedNestedExport");
const { generateNigraniDashboardUnitsExport } = require("../utils/nigraniProjectUnitsExport");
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
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned,
    organization,
    minApprovalYear,
    maxApprovalYear,
  } = query;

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
    isMsdp: resolvedIsMsdp,
    isNigrani,
    minCost,
    maxCost,
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned,
    organization,
    minApprovalYear,
    maxApprovalYear,
  };
};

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
      getPmjvkQueryFilters(req.query)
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
      getPmjvkQueryFilters(req.query)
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
    const filters = getPmjvkQueryFilters(req.query);
    const isExport = String(req.query.export || "").toLowerCase() === "true";
    if (isExport && parseIsNigrani(filters.isNigrani) === true) {
      const data = await dashboardService.getPmjvkDashboardProjectUnitsPaginated({
        ...filters,
        export: "true",
      });
      const payload = await generateNigraniDashboardUnitsExport(data);
      return sendExportResponse(res, payload);
    }
    const data =
      await dashboardService.getPmjvkDashboardProjectUnitsPaginated(filters);
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDashboardHeaderData = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDashboardHeaderData(
      getPmjvkQueryFilters(req.query)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseStatusCounts(
      getPmjvkQueryFilters(req.query)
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
      getPmjvkQueryFilters(req.query)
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
      await dashboardService.getPmjvkStatewiseAspirationalBlockCounts();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkYearwiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkYearwiseStatusCounts(
      getPmjvkQueryFilters(req.query)
    );
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseGeotaggedBreakdown = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseGeotaggedBreakdown(
      getPmjvkQueryFilters(req.query)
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
    const filters = getPmjvkQueryFilters(req.query);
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
      getPmjvkQueryFilters(req.query)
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
      getPmjvkQueryFilters(req.query)
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getPmjvkDashboardSummary = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkDashboardSummary(
      getPmjvkQueryFilters(req.query)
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
    const data = await dashboardService.getPmjvkDashboardMotherSanction({
      stateId,
      yearId,
    });
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPfmsDataAggregates = async (req, res) => {
  try {
    const { stateId } = req.query;
    const data = await dashboardService.getPfmsDataAggregates({ stateId });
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
  getPmjvkDashboardHeaderData,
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

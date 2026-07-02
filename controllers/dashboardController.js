const dashboardService = require("../services/dashboardService");
const { resFound, resServerError, resReqError } = require("../utils/response");

const getPmjvkQueryFilters = (query) => {
  const {
    stateId,
    districtId,
    year,
    status,
    aspirationalBlock,
    isMsdp,
    isTrue,
    isNigrani,
    greaterThan150Cr,
    specialStatus,
    amount,
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned
  } = query;

  // Use isMsdp if provided; otherwise, fallback to isTrue
  const resolvedIsMsdp = (isMsdp !== undefined && isMsdp !== null && String(isMsdp).trim() !== "")
    ? isMsdp
    : isTrue;

  return {
    stateId,
    districtId,
    year,
    status,
    aspirationalBlock,
    isMsdp: resolvedIsMsdp,
    isNigrani,
    greaterThan150Cr,
    specialStatus,
    amount,
    page,
    size,
    isGeotagged,
    isFieldOfficerAssigned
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
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkDashboardSectorWise(
      filters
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
    const data =
      await dashboardService.getPmjvkDashboardProjectUnitsPaginated(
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

const getPmjvkDashboardHeaderData = async (req, res) => {
  try {
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkDashboardHeaderData(
      filters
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
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkStatewiseStatusCounts(
      filters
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
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkDistrictwiseStatusCounts(
      filters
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
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkYearwiseStatusCounts(
      filters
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
    const filters = getPmjvkQueryFilters(req.query);
    delete filters.isNigrani;
    const data = await dashboardService.getPmjvkYearwiseUcStatus(
      filters
    );
    return resFound(res, data);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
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
  getPmjvkDistrictwiseGeotaggedBreakdown,
  getPmjvkYearwiseUcStatus,
};

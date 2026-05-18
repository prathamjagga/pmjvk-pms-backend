const dashboardService = require("../services/dashboardService");
const { resFound, resServerError, resReqError } = require("../utils/response");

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
    const { stateId, districtId, year, status, aspirationalBlock } = req.query;
    const data = await dashboardService.getPmjvkDashboard({
      stateId,
      districtId,
      year,
      status,
      aspirationalBlock,
    });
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
    const {
      stateId,
      districtId,
      year,
      status,
      aspirationalBlock,
      page,
      size,
    } = req.query;
    const data = await dashboardService.getPmjvkDashboardProjectUnitsPaginated({
      stateId,
      districtId,
      year,
      status,
      aspirationalBlock,
      page,
      size,
    });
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
    const { stateId, year } = req.query;
    const data = await dashboardService.getPmjvkDashboardHeaderData({
      stateId,
      year,
    });
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseStatusCounts = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseStatusCounts();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkDistrictwiseStatusCounts = async (req, res) => {
  try {
    const { stateId } = req.query;
    const data = await dashboardService.getPmjvkDistrictwiseStatusCounts({
      stateId,
    });
    return resFound(res, data);
  } catch (error) {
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

const getPmjvkStatewiseCentralRelease = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseCentralRelease();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkStatewiseUtilization = async (req, res) => {
  try {
    const data = await dashboardService.getPmjvkStatewiseUtilization();
    return resFound(res, data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getPmjvkYearwiseStatusCounts = async (req, res) => {
  try {
    const { stateId } = req.query;
    const data = await dashboardService.getPmjvkYearwiseStatusCounts({
      stateId,
    });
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
  getPmjvkDashboardProjectUnitsPaginated,
  getPmjvkDashboardHeaderData,
  getPmjvkStatewiseStatusCounts,
  getPmjvkDistrictwiseStatusCounts,
  getPmjvkYearwiseStatusCounts,
  getPmjvkStatewiseAspirationalBlockCounts,
  getPmjvkStatewiseCentralRelease,
  getPmjvkStatewiseUtilization,
};

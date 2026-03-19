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

module.exports = {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
};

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

module.exports = { getDashboard };

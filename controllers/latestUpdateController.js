const latestUpdateService = require("../services/latestUpdateService");
const { resServerError, resPaginationDoc } = require("../utils/response");

const getAllLatestUpdates = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const result = await latestUpdateService.getAllLatestUpdates(page, limit);
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getAllLatestUpdates,
};


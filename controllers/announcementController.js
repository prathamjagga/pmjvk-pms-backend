const announcementService = require("../services/announcementService");
const { resServerError, resPaginationDoc } = require("../utils/response");

const getAllAnnouncements = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const result = await announcementService.getAllAnnouncements(page, limit);
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getAllAnnouncements,
};


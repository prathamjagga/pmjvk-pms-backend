const db = require("../models");

const getAllLatestUpdates = async (page = 1, limit = 20) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 20);
  const offset = (pageNum - 1) * limitNum;

  const { count, rows } = await db.latestUpdates.findAndCountAll({
    order: [["date", "DESC"], ["createdAt", "DESC"]],
    limit: limitNum,
    offset,
  });

  return {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

module.exports = {
  getAllLatestUpdates,
};


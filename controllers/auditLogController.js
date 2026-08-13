"use strict";

const { Op } = require("sequelize");
const db = require("../models");

const getAuditLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      userId,
      username,
      action,
      module,
      method,
      statusCode,
      startDate,
      endDate,
      ip,
    } = req.query;

    const where = {};

    if (userId)     where.userId     = userId;
    if (username)   where.username   = { [Op.iLike]: `%${username}%` };
    if (action)     where.action     = { [Op.iLike]: `%${action}%` };
    if (module)     where.module     = { [Op.iLike]: `%${module}%` };
    if (method)     where.method     = method.toUpperCase();
    if (statusCode) where.statusCode = Number(statusCode);
    if (ip)         where.ip         = { [Op.iLike]: `%${ip}%` };

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(startDate);
      if (endDate)   where.createdAt[Op.lte] = new Date(new Date(endDate).setHours(23, 59, 59, 999));
    }

    const offset = (Number(page) - 1) * Number(limit);

    const { count, rows } = await db.auditLog.findAndCountAll({
      where,
      order: [["id", "DESC"]],
      limit:  Number(limit),
      offset,
    });

    return res.status(200).json({
      statusCode: "200",
      statusMessage: "Audit logs fetched successfully",
      data: {
        total:       count,
        page:        Number(page),
        limit:       Number(limit),
        totalPages:  Math.ceil(count / Number(limit)),
        logs:        rows,
      },
    });
  } catch (error) {
    console.error("getAuditLogs error:", error);
    return res.status(500).json({ statusCode: "500", statusMessage: "Internal server error", error: [] });
  }
};

module.exports = { getAuditLogs };

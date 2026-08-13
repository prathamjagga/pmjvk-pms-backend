const auditLogController = require("../controllers/auditLogController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

// Admin-only: view all audit logs with filters and pagination
routes.get("/", authMiddleware, auditLogController.getAuditLogs);

module.exports = routes;

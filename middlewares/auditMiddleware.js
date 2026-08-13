"use strict";

const { auditLog } = require("../utils/auditLogger");

// Extract module name from URL path e.g. /api/v1/pms/project/... → "project"
function extractModule(url) {
  const match = url.match(/\/api\/v1\/pms\/([^/?]+)/);
  return match ? match[1] : null;
}

// Map HTTP method + status to a readable action label
function resolveAction(method, url, statusCode) {
  const mod = extractModule(url) || "unknown";
  if (method === "POST"   && url.includes("/login"))  return "LOGIN_ATTEMPT";
  if (method === "POST"   && url.includes("/logout"))  return "LOGOUT";
  if (method === "GET")    return `VIEW_${mod.toUpperCase()}`;
  if (method === "POST")   return `CREATE_${mod.toUpperCase()}`;
  if (method === "PUT" || method === "PATCH") return `UPDATE_${mod.toUpperCase()}`;
  if (method === "DELETE") return `DELETE_${mod.toUpperCase()}`;
  return `${method}_${mod.toUpperCase()}`;
}

/**
 * Automatically audit every authenticated request.
 * Must be placed AFTER authMiddleware so req.user is populated.
 * Logs after the response is sent (res finish event) — zero latency impact.
 */
const auditMiddleware = (req, res, next) => {
  res.on("finish", () => {
    // Only log if user is authenticated (authMiddleware set req.user)
    if (!req.user) return;

    const method     = req.method;
    const url        = req.originalUrl || req.url;
    const statusCode = res.statusCode;
    const ip         = req.ip || req.headers["x-forwarded-for"] || null;
    const userAgent  = req.headers["user-agent"] || null;
    const referrer   = req.headers["referer"] || req.headers["referrer"] || null;
    const userId     = req.user?.userId ? String(req.user.userId) : null;
    const username   = req.user?.phoneNumber || null;
    const mod        = extractModule(url);
    const action     = resolveAction(method, url, statusCode);

    // Fire-and-forget — never block the response
    auditLog(action, {
      userId,
      username,
      ip,
      method,
      url,
      statusCode,
      module: mod,
      userAgent,
      referrer,
    }).catch(() => {});
  });

  next();
};

module.exports = auditMiddleware;

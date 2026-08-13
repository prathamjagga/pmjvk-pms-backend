"use strict";

const fs = require("fs");
const path = require("path");

// File fallback — used only if DB write fails
const logDir = path.join(__dirname, "../logs");
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
const auditStream = fs.createWriteStream(
  path.join(logDir, "audit.log"),
  { flags: "a" }
);

/**
 * Write a structured audit entry to the audit_logs DB table (primary)
 * and logs/audit.log file (fallback).
 *
 * @param {string} action  - e.g. "LOGIN_SUCCESS", "LOGOUT", "PASSWORD_CHANGE"
 * @param {object} details - { userId, ip, ...any extra fields }
 */
const auditLog = async (action, details = {}) => {
  const {
    userId = null,
    username = null,
    ip = null,
    method = null,
    url = null,
    statusCode = null,
    module: mod = null,
    userAgent = null,
    referrer = null,
    ...meta
  } = details;
  const timestamp = new Date().toISOString();

  // Primary: write to DB (persistent across container restarts)
  try {
    const db = require("../models");
    await db.auditLog.create({
      action,
      userId,
      username,
      ip,
      method,
      url,
      statusCode,
      module: mod,
      userAgent,
      referrer,
      meta: Object.keys(meta).length ? meta : null,
    });
  } catch (dbErr) {
    // DB unavailable — fall back to file log so nothing is lost
    console.error("[AUDIT] DB write failed, falling back to file:", dbErr.message);
    const entry = JSON.stringify({ timestamp, action, userId, username, ip, method, url, statusCode, module: mod, userAgent, referrer, ...meta });
    auditStream.write(entry + "\n");
  }
};

module.exports = { auditLog };

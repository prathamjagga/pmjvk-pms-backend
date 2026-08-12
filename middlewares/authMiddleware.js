"use strict";

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const redisService = require("../utils/redisService");
const { unauthenticatedResponse } = require("../utils/response");

// Inactivity timeout in minutes (default 20, override via SESSION_INACTIVITY_MIN)
const getInactivityTtl = () =>
  parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;

// Case VII: check whether the token has been blacklisted (logged out) via Redis.
// If Redis is disabled via env, skip the check (fail-open — acceptable for dev/no-Redis setups).
// If Redis is enabled but unavailable, fail-closed for security.
const isTokenBlacklisted = async (tokenHash) => {
  if (process.env.REDIS_ENABLED !== "true") return false; // Redis disabled → skip check
  if (!redisService.isConnected()) return true; // Redis enabled but down → deny to be safe
  try {
    const entry = await redisService.get(`blacklist:${tokenHash}`);
    return !!entry;
  } catch {
    return true; // Redis error → fail closed
  }
};

// Password-change session invalidation: reject tokens issued before the most recent
// password change for this user. Fails open (does not block) when Redis is unavailable
// because the JWT blacklist check already fails-closed in that scenario.
const isInvalidatedByPasswordChange = async (decoded) => {
  if (!redisService.isConnected()) return false;
  if (!decoded?.userId) return false;
  try {
    const changedAt = await redisService.get(`user:pw_changed:${decoded.userId}`);
    if (!changedAt) return false;
    return decoded.iat < Number(changedAt);
  } catch {
    return false;
  }
};

// Case VIII: sliding-window inactivity check.
// On every authenticated request the TTL for the activity key is refreshed.
// A missing key means the session timed out due to inactivity.
const checkAndRefreshActivity = async (tokenHash) => {
  if (!redisService.isConnected()) return true; // Redis unavailable → don't block

  const key = `session:activity:${tokenHash}`;
  try {
    const isActive = await redisService.get(key);
    if (!isActive) return false; // key expired → inactivity timeout
    await redisService.set(key, 1, getInactivityTtl()); // slide the window
    return true;
  } catch {
    return true; // Redis error → fail open
  }
};

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) return unauthenticatedResponse(res, "User not authenticated");

    const token = authHeader.split(" ")[1];
    if (!token) return unauthenticatedResponse(res, "User not authenticated");

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

    // Case VII: reject blacklisted (logged-out) tokens
    if (await isTokenBlacklisted(tokenHash)) {
      return unauthenticatedResponse(res, "Token has been revoked. Please log in again.");
    }

    // Invalidate sessions issued before a password change
    if (await isInvalidatedByPasswordChange(decoded)) {
      return unauthenticatedResponse(
        res,
        "Session invalidated due to password change. Please log in again."
      );
    }

    // Case VIII: enforce inactivity timeout
    const stillActive = await checkAndRefreshActivity(tokenHash);
    if (!stillActive) {
      return unauthenticatedResponse(
        res,
        "Session expired due to inactivity. Please log in again."
      );
    }

    req.user = decoded;
    next();
  } catch (error) {
    if (error.name !== "TokenExpiredError" && error.name !== "JsonWebTokenError") {
      console.error("authMiddleware unexpected error:", error);
    }
    return unauthenticatedResponse(res, "Invalid or expired token");
  }
};

module.exports = authMiddleware;

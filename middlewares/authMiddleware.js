"use strict";

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const redisService = require("../utils/redisService");
const db = require("../models");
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

// Case II: verify the JWT's tokenVersion matches the current value stored in DB.
// tokenVersion is incremented on logout, instantly invalidating all previously issued
// tokens for that user — even those replayed via Bearer header after cookie-based logout.
// Redis is used as a short-lived cache to avoid a DB query on every request.
const verifyTokenVersion = async (decoded) => {
  if (decoded.tokenVersion == null) return true; // pre-migration token — allow during transition
  if (!decoded.userId) return false;

  const cacheKey = `user:tv:${decoded.userId}`;

  // Try Redis cache first (fast path)
  if (redisService.isConnected()) {
    try {
      const cached = await redisService.get(cacheKey);
      if (cached !== null) {
        return Number(cached) === decoded.tokenVersion;
      }
    } catch { /* fall through to DB */ }
  }

  // DB lookup (works without Redis; also used on cache miss)
  try {
    const user = await db.users.findOne({
      where: { Id: decoded.userId },
      attributes: ["tokenVersion"],
    });
    const current = user?.tokenVersion ?? 1;

    // Populate cache for next request
    if (redisService.isConnected()) {
      try { await redisService.set(cacheKey, current, 300); } catch { /* ignore */ }
    }

    return current === decoded.tokenVersion;
  } catch {
    return true; // DB error — fail open so a DB hiccup doesn't lock everyone out
  }
};

// Case VIII: sliding-window inactivity check.
// On every authenticated request the TTL for the activity key is refreshed.
// If the key is missing (Redis flush / restart), we re-seed it from the JWT's
// remaining TTL so a redis flushall does not log everyone out.
const checkAndRefreshActivity = async (tokenHash, decoded) => {
  if (!redisService.isConnected()) return true; // Redis unavailable → don't block

  const key = `session:activity:${tokenHash}`;
  try {
    const isActive = await redisService.get(key);
    const inactivityTtl = getInactivityTtl();

    if (!isActive) {
      // Key missing — Redis was flushed or restarted.
      // Re-seed from the shorter of: inactivity window vs JWT remaining life.
      const jwtRemaining = decoded.exp
        ? decoded.exp - Math.floor(Date.now() / 1000)
        : inactivityTtl;
      if (jwtRemaining <= 0) return false; // JWT itself expired — reject
      await redisService.set(key, 1, Math.min(inactivityTtl, jwtRemaining));
      return true;
    }

    await redisService.set(key, 1, inactivityTtl); // slide the window
    return true;
  } catch {
    return true; // Redis error → fail open
  }
};

const isValidServiceKey = (req) => {
  const serviceKey = req.headers["x-service-key"];
  const expectedKey = process.env.PMS_SERVICE_KEY || "change-me-shared-secret";
  return Boolean(serviceKey && serviceKey === expectedKey);
};

const authMiddleware = async (req, res, next) => {
  try {
    // Case I: web clients send JWT via httpOnly cookie (set at login, never in response body).
    // Mobile clients (x-client: mobile) still use Authorization header as they cannot
    // reliably persist httpOnly cookies across native app sessions.
    const cookieToken = req.cookies?.auth_token;
    const authHeader = req.headers["authorization"];
    const token = cookieToken || authHeader?.split(" ")[1];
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

    // Case II: reject tokens whose tokenVersion no longer matches the DB — i.e. the user logged out
    if (!await verifyTokenVersion(decoded)) {
      return unauthenticatedResponse(res, "Session has been terminated. Please log in again.");
    }

    // Case VIII: enforce inactivity timeout
    const stillActive = await checkAndRefreshActivity(tokenHash, decoded);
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

// Master (and similar) routes used by both the logged-in UI and internal
// services: accept a valid JWT or the shared x-service-key.
const authOrServiceKey = (req, res, next) => {
  if (isValidServiceKey(req)) {
    req.isServiceCall = true;
    return next();
  }
  return authMiddleware(req, res, next);
};

module.exports = authMiddleware;
module.exports.authOrServiceKey = authOrServiceKey;

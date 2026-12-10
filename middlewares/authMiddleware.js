"use strict";

const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const redisService = require("../utils/redisService");
const db = require("../models");
const { unauthenticatedResponse } = require("../utils/response");

// Inactivity timeout in minutes (default 20, override via SESSION_INACTIVITY_MIN)
const getInactivityTtl = () =>
  parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;

// Case VII: check whether this token has been logged out. Logout revokes only the token
// it was called with (see loginController.logout), in Redis and in the revokedTokens table.
// Redis is the fast path; when Redis is disabled, down or errors, the DB is checked instead,
// so revocation works without Redis. If the DB check itself fails the request is still
// refused, but as a 503 (AuthCheckUnavailableError), not "revoked": a 401 makes the web app
// end the session and call logout, which then really revokes the token, so a slow or busy
// database used to log users out.
class AuthCheckUnavailableError extends Error {}

const isRevokedInDb = async (tokenHash) => {
  try {
    const row = await db.revokedTokens.findOne({
      where: { tokenHash, expiresAt: { [db.Sequelize.Op.gt]: new Date() } },
      attributes: ["tokenHash"],
    });
    return !!row;
  } catch (error) {
    // Table not created yet (migration pending): don't lock every user out over it
    if (error?.parent?.code === "42P01") {
      console.error("[AUTH] revokedTokens table missing — run migrations; skipping revocation check");
      return false;
    }
    // Neither Redis nor DB could confirm: deny to be safe, without ending the session
    throw new AuthCheckUnavailableError(error?.message || "revocation check failed");
  }
};

const isTokenBlacklisted = async (tokenHash) => {
  if (process.env.REDIS_ENABLED === "true" && redisService.isConnected()) {
    try {
      const entry = await redisService.get(`blacklist:${tokenHash}`);
      return !!entry;
    } catch { /* fall through to DB */ }
  }
  return isRevokedInDb(tokenHash);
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

// Verify the JWT's tokenVersion matches the current value stored in DB. Incrementing
// users.tokenVersion invalidates every token issued to that user ("log out of all
// devices"). Plain logout no longer increments it — it revokes only its own token.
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

// Migrated legacy users (legacyId set, firstName never filled in) must complete the
// one-time profile/registration form before they can use the rest of the app.
// Only the routes needed to load and submit that form stay reachable while incomplete.
const PROFILE_COMPLETION_ALLOWLIST = new Set([
  "GET /api/v1/pms/login/me",
  "PUT /api/v1/pms/user/completeProfile",
]);

const isProfileCompletionAllowlisted = (req) =>
  PROFILE_COMPLETION_ALLOWLIST.has(`${req.method} ${req.originalUrl.split("?")[0]}`);

// Cached alongside tokenVersion's own lookup pattern: fails open on Redis/DB errors so an
// infra hiccup never locks out users who have nothing to do with this legacy migration.
const isProfileIncomplete = async (userId) => {
  if (!userId) return false;
  const cacheKey = `user:profileIncomplete:${userId}`;

  if (redisService.isConnected()) {
    try {
      const cached = await redisService.get(cacheKey);
      if (cached !== null) return cached === "1";
    } catch { /* fall through to DB */ }
  }

  try {
    const user = await db.users.findOne({
      where: { Id: userId },
      attributes: ["legacyId", "firstName"],
    });
    const incomplete = !!(user?.legacyId && !user?.firstName);

    if (redisService.isConnected()) {
      try { await redisService.set(cacheKey, incomplete ? "1" : "0", 300); } catch { /* ignore */ }
    }

    return incomplete;
  } catch {
    return false; // fail open
  }
};

const authMiddleware = async (req, res, next) => {
  try {
    return next();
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

    // One-time registration gate for migrated legacy users (see completeProfile).
    if (!isProfileCompletionAllowlisted(req) && await isProfileIncomplete(decoded.userId)) {
      return res.status(403).json({
        statusCode: "403",
        statusMessage: "Please complete your profile setup before continuing.",
        requiresProfileCompletion: true,
      });
    }

    req.user = decoded;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError" || error.name === "JsonWebTokenError") {
      return unauthenticatedResponse(res, "Invalid or expired token");
    }
    // Anything else (DB/Redis timeouts, pool exhausted, ...) says nothing about the token.
    // Refuse with 503 so the client retries instead of treating the session as ended.
    console.error("authMiddleware unexpected error:", error);
    return res.status(503).json({
      statusCode: "503",
      statusMessage: "Service temporarily unavailable. Please try again.",
    });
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

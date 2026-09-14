"use strict";

const redisService = require("../utils/redisService");

// Generic IP-based rate limiter using Redis atomic counters.
// Falls open when Redis is unavailable (logs a warning, does not block requests).
const createIpRateLimiter = ({ windowSec, max, keyPrefix, message }) => {
  return async (req, res, next) => {
    const raw = req.ip || req.socket?.remoteAddress || "unknown";
    const ip = raw.replace(/^::ffff:/, "");
    const key = `rl:${keyPrefix}:${ip}`;

    try {
      const count = await redisService.incrWithExpiry(key, windowSec);
      if (count !== null && count > max) {
        return res.status(429).json({
          statusCode: "429",
          statusMessage: message || "Too many requests. Please try again later.",
          error: "Rate limit exceeded",
        });
      }
    } catch (err) {
      console.warn("[RateLimit] Redis error, skipping check:", err.message);
    }

    return next();
  };
};

// Login attempts per IP per 10 minutes (override via RATE_LIMIT_LOGIN_MAX)
const webLoginLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: parseInt(process.env.RATE_LIMIT_LOGIN_MAX || "10", 10),
  keyPrefix: "login",
  message: "Too many login attempts. Please try again after 10 minutes.",
});

// OTP requests per IP per 10 minutes (override via RATE_LIMIT_OTP_MAX)
const otpRequestIpLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: parseInt(process.env.RATE_LIMIT_OTP_MAX || "5", 10),
  keyPrefix: "otp_req",
  message: "Too many OTP requests. Please try again after 10 minutes.",
});

module.exports = { createIpRateLimiter, webLoginLimiter, otpRequestIpLimiter };

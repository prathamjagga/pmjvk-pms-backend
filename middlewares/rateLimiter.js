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

// 10 login attempts per IP per 10 minutes
const webLoginLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: 10,
  keyPrefix: "login",
  message: "Too many login attempts. Please try again after 10 minutes.",
});

// 5 OTP requests per IP per 10 minutes
const otpRequestIpLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: 5,
  keyPrefix: "otp_req",
  message: "Too many OTP requests. Please try again after 10 minutes.",
});

module.exports = { createIpRateLimiter, webLoginLimiter, otpRequestIpLimiter };

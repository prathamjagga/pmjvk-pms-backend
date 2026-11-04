"use strict";

const redisService = require("../utils/redisService");

const getClientIp = (req) => {
  const raw = req.ip || req.socket?.remoteAddress || "unknown";
  return raw.replace(/^::ffff:/, "");
};

const sendRateLimited = (res, message) =>
  res.status(429).json({
    statusCode: "429",
    statusMessage: message || "Too many requests. Please try again later.",
    error: "Rate limit exceeded",
  });

// Generic IP-based rate limiter using Redis atomic counters.
// Falls open when Redis is unavailable (logs a warning, does not block requests).
//
// failedOnly: count only requests that end in an error response (HTTP >= 400).
// Successful logins then never use up the quota, so many users sharing one office/NAT
// IP are not blocked by each other — only repeated failures (brute force) are.
const createIpRateLimiter = ({ windowSec, max, keyPrefix, message, failedOnly = false }) => {
  return async (req, res, next) => {
    const key = `rl:${keyPrefix}:${getClientIp(req)}`;

    try {
      if (failedOnly) {
        const current = parseInt((await redisService.get(key)) || "0", 10);
        if (current >= max) return sendRateLimited(res, message);

        res.on("finish", () => {
          if (res.statusCode >= 400 && res.statusCode !== 429) {
            redisService.incrWithExpiry(key, windowSec).catch(() => {});
          }
        });
      } else {
        const count = await redisService.incrWithExpiry(key, windowSec);
        if (count !== null && count > max) return sendRateLimited(res, message);
      }
    } catch (err) {
      console.warn("[RateLimit] Redis error, skipping check:", err.message);
    }

    return next();
  };
};

// Web login (/webLogin, /token): failed attempts per IP per 10 minutes
// (override via RATE_LIMIT_LOGIN_MAX). Successful logins are not counted.
const webLoginLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: parseInt(process.env.RATE_LIMIT_LOGIN_MAX || "30", 10),
  keyPrefix: "login_fail",
  message: "Too many failed login attempts. Please try again after 10 minutes.",
  failedOnly: true,
});

// OTP requests per IP per 10 minutes (override via RATE_LIMIT_OTP_MAX)
const otpRequestIpLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: parseInt(process.env.RATE_LIMIT_OTP_MAX || "5", 10),
  keyPrefix: "otp_req",
  message: "Too many OTP requests. Please try again after 10 minutes.",
});

// Mobile OTP login (/login) per IP per 10 minutes (override via RATE_LIMIT_MOBILE_OTP_IP_MAX).
// Kept higher than otpRequestIpLimiter because field officers on mobile data sit behind
// carrier-grade NAT and share public IPs. Abuse per number is still capped by the
// per-phone limit (5 / 10 min) inside loginController.login.
const mobileOtpIpLimiter = createIpRateLimiter({
  windowSec: 10 * 60,
  max: parseInt(process.env.RATE_LIMIT_MOBILE_OTP_IP_MAX || "50", 10),
  keyPrefix: "otp_req_mobile",
  message: "Too many OTP requests. Please try again after 10 minutes.",
});

module.exports = { createIpRateLimiter, webLoginLimiter, otpRequestIpLimiter, mobileOtpIpLimiter };

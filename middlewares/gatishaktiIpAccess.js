"use strict";

const { isIP } = require("node:net");

const normalizeIp = (value) => {
  const ip = String(value || "").trim().replace(/^::ffff:/i, "");
  return ip.includes(":") ? ip.toLowerCase() : ip;
};

const readAllowedIps = (value, variableName) => {
  const ips = String(value || "")
    .split(",")
    .map((ip) => ip.trim())
    .filter(Boolean);

  for (const ip of ips) {
    if (isIP(ip) === 0) {
      throw new Error(`Invalid IP in ${variableName}: ${ip}`);
    }
  }

  return new Set(ips.map(normalizeIp));
};

const allowedIps = readAllowedIps(
  process.env.GATISHAKTI_ALLOWED_IPS || "164.100.211.94, 164.100.152.163",
  "GATISHAKTI_ALLOWED_IPS"
);
const trustedProxyIps = readAllowedIps(
  process.env.GATISHAKTI_TRUSTED_PROXY_IPS,
  "GATISHAKTI_TRUSTED_PROXY_IPS"
);

const getClientIp = (req) => {
  const remoteIp = normalizeIp(req.socket?.remoteAddress);
  if (!trustedProxyIps.has(remoteIp)) {
    return remoteIp;
  }

  const forwardedIps = String(req.headers["x-forwarded-for"] || "")
    .split(",")
    .map(normalizeIp)
    .filter(Boolean);
  let clientIp = remoteIp;

  for (let index = forwardedIps.length - 1; index >= 0; index -= 1) {
    if (!trustedProxyIps.has(clientIp)) break;
    if (isIP(forwardedIps[index]) === 0) return "";
    clientIp = forwardedIps[index];
  }

  return clientIp === remoteIp ? "" : clientIp;
};

const gatishaktiIpAccess = (req, res, next) => {
  const clientIp = getClientIp(req);
  if (allowedIps.size > 0 && !allowedIps.has(clientIp)) {
    return res.status(403).json({
      statusCode: "403",
      statusMessage: "Access denied",
      error: [],
    });
  }

  return next();
};

module.exports = gatishaktiIpAccess;

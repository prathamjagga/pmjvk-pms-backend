"use strict";

// Strip HTML/script tags and null bytes from any string value in the request body.
// This is defence-in-depth: the Zod schemas further reject field-specific invalid patterns.
const sanitizeValue = (val) => {
  if (typeof val !== "string") return val;
  return val
    .replace(/<[^>]*>/g, "")   // strip HTML tags
    .replace(/\x00/g, "")      // strip null bytes
    .trim();
};

const sanitizeObject = (obj) => {
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  if (obj !== null && typeof obj === "object") {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = sanitizeObject(v);
    }
    return out;
  }
  return sanitizeValue(obj);
};

// Case IX: sanitize request body on every route before it reaches controllers.
const sanitizeBody = (req, res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeObject(req.body);
  }
  next();
};

module.exports = { sanitizeBody };

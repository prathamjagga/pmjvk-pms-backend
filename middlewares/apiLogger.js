"use strict";

const { writeEntry, redact } = require("../utils/dailyLog");
const { runWithRequest, actorFromReq } = require("../utils/requestContext");

// Daily API request/response log: logs/api-YYYY-MM-DD.txt, one JSON entry per line.
// Records who called (userId / phone / IP), when, the request body and the response body.
// Secrets (passwords, PINs, OTPs, tokens, captcha) are masked before anything is written.
// The requestId on each line matches the DB changes that request made in changes-YYYY-MM-DD.txt.

const MAX_BODY_CHARS = Number.parseInt(process.env.API_LOG_MAX_BODY_CHARS || "10000", 10);
const ENABLED = process.env.API_LOG_ENABLED !== "false";

const truncate = (value) => {
  if (value === undefined) return undefined;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text === undefined || text.length <= MAX_BODY_CHARS) return value;
  return `${text.slice(0, MAX_BODY_CHARS)}... [truncated, ${text.length} chars]`;
};

const prepareBody = (body) => {
  if (body === undefined || body === null || body === "") return undefined;
  if (Buffer.isBuffer(body)) return `[binary ${body.length} bytes]`;
  if (typeof body === "string") {
    try { return truncate(redact(JSON.parse(body))); } catch { return truncate(body); }
  }
  return truncate(redact(body));
};

const describeFiles = (req) => {
  let files = [];
  if (Array.isArray(req.files)) files = [...req.files];
  else if (req.files) files = Object.values(req.files).flat();
  if (req.file) files.push(req.file);
  if (!files.length) return undefined;
  return files.map((f) => ({ field: f.fieldname, name: f.originalname, size: f.size, type: f.mimetype }));
};

const apiLogger = (req, res, next) => {
  // The request context is set up even when API logging is off: the DB change log relies on it.
  runWithRequest(req, () => {
    if (!ENABLED) return next();

    const start = Date.now();
    let responseBody;

    // res.json() ends up in res.send(), so capturing send covers both.
    const originalSend = res.send;
    res.send = function (body) {
      responseBody = body;
      return originalSend.call(this, body);
    };

    res.on("finish", () => {
      try {
        const contentType = String(res.getHeader("content-type") || "");
        const isJsonOrText = !contentType || /json|text/i.test(contentType);
        const { requestId, user, method, url, ip } = actorFromReq(req);

        writeEntry("api", {
          requestId,
          method,
          url,
          status: res.statusCode,
          durationMs: Date.now() - start,
          user,
          ip,
          userAgent: req.headers["user-agent"] || null,
          query: Object.keys(req.query || {}).length ? redact(req.query) : undefined,
          requestBody: prepareBody(req.body && Object.keys(req.body).length ? req.body : undefined),
          files: describeFiles(req),
          responseBody: isJsonOrText
            ? prepareBody(responseBody)
            : `[${contentType || "non-text"} response]`,
        }, new Date(start));
      } catch (err) {
        console.error("[API LOG] failed to log request:", err.message);
      }
    });

    next();
  });
};

module.exports = apiLogger;

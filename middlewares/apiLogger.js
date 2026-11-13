"use strict";

const { writeEntry, redact } = require("../utils/dailyLog");
const { runWithRequest, actorFromReq } = require("../utils/requestContext");

// Logs every API hit (who, when, request, response) to the daily log file
// (logs/DD-MM-YYYY-logs.txt). Secrets (passwords, PINs, OTPs, tokens, captcha) are masked.
// The requestId links this entry to the DB "change" entries the same request produced.

const SERVICE = "pms";
const MAX_BODY_CHARS = Number.parseInt(process.env.API_LOG_MAX_BODY_CHARS || "10000", 10);
const ENABLED = process.env.API_LOG_ENABLED !== "false";
// Log-ingest calls from pmjvk-fms-ms carry other entries, not a real API hit — don't log them again.
const SKIP_URLS = [/^\/api\/internal\/logs\b/];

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
    if (!ENABLED || SKIP_URLS.some((re) => re.test(req.originalUrl || req.url))) return next();

    const start = new Date();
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

        writeEntry({
          at: start,
          service: SERVICE,
          type: "api",
          requestId,
          method,
          url,
          status: res.statusCode,
          durationMs: Date.now() - start.getTime(),
          user,
          ip,
          userAgent: req.headers["user-agent"] || null,
          query: Object.keys(req.query || {}).length ? redact(req.query) : undefined,
          requestBody: prepareBody(req.body && Object.keys(req.body).length ? req.body : undefined),
          files: describeFiles(req),
          responseBody: isJsonOrText ? prepareBody(responseBody) : `[${contentType || "non-text"} response]`,
        });
      } catch (err) {
        console.error("[API LOG] failed to log request:", err.message);
      }
    });

    next();
  });
};

module.exports = apiLogger;

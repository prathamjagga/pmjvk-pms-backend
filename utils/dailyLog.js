"use strict";

const fs = require("fs");
const path = require("path");

// Shared helpers for the daily log files in logs/ (api-YYYY-MM-DD.txt, changes-YYYY-MM-DD.txt).

const LOG_DIR = path.join(__dirname, "../logs");
const TIMEZONE = process.env.API_LOG_TIMEZONE || "Asia/Kolkata";

if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

const SENSITIVE_KEY = /pass(word|wd)?|^pin$|pin(hash|code)?$|^otp|otp$|token|secret|captcha|authorization|cookie|hash$|api_?key|service_?key/i;

const dateParts = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}.${ms}` };
};

// One open stream per log prefix; it moves to a new file the first time a write lands on a new date.
const streams = new Map();
const getStream = (prefix, day) => {
  const current = streams.get(prefix);
  if (current && current.day === day) return current.stream;
  if (current) current.stream.end();
  const stream = fs.createWriteStream(path.join(LOG_DIR, `${prefix}-${day}.txt`), { flags: "a" });
  stream.on("error", (err) => console.error(`[${prefix} log] write failed:`, err.message));
  streams.set(prefix, { day, stream });
  return stream;
};

const writeEntry = (prefix, entry, at = new Date()) => {
  const { day, time } = dateParts(at);
  getStream(prefix, day).write(JSON.stringify({ date: day, time, ...entry }) + "\n");
};

const redact = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (Buffer.isBuffer(value)) return `[binary ${value.length} bytes]`;
  if (value instanceof Date) return value;
  if (depth > 8) return "[nested]";
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? "***" : redact(v, depth + 1);
    }
    return out;
  }
  return value;
};

module.exports = { dateParts, getStream, writeEntry, redact };

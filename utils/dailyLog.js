"use strict";

const fs = require("fs");
const path = require("path");

// ONE log file per day for the whole system: logs/DD-MM-YYYY-logs.txt (IST dates).
// Holds, one JSON object per line:
//   type "api"    — every API hit on pms-backend and pmjvk-fms-ms (request + response)
//   type "change" — every DB row updated/deleted, with before/after values
// pmjvk-fms-ms sends its entries here via POST /api/internal/logs.
// At 23:55 IST the file is uploaded to the file server (see utils/logUploader.js).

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
  return {
    fileDay: `${p.day}-${p.month}-${p.year}`, // 13-11-2026
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}.${ms}`,
  };
};

const logFileName = (date = new Date()) => `${dateParts(date).fileDay}-logs.txt`;
const logFilePath = (date = new Date()) => path.join(LOG_DIR, logFileName(date));

// Whether today's file was already on this disk when the process started. In a fresh pod it is
// not, and logUploader first restores the day's copy from the file server (see restoreLogFile).
const BOOT_FILE_DAY = dateParts(new Date()).fileDay;
const BOOT_FILE_EXISTED = fs.existsSync(path.join(LOG_DIR, `${BOOT_FILE_DAY}-logs.txt`));

// One open stream; it moves to a new file the first time a write lands on a new day.
let current = null;
const getStream = (fileDay) => {
  if (current && current.fileDay === fileDay) return current.stream;
  if (current) current.stream.end();
  const stream = fs.createWriteStream(path.join(LOG_DIR, `${fileDay}-logs.txt`), { flags: "a" });
  stream.on("error", (err) => console.error("[DAILY LOG] write failed:", err.message));
  current = { fileDay, stream };
  return stream;
};

// Closes the open stream and resolves once everything written so far is on disk.
const closeStream = () => new Promise((resolve) => {
  if (!current) return resolve();
  const { stream } = current;
  current = null;
  stream.end(resolve);
});

// While paused (a restored copy is being merged into the file), lines are held in memory.
let paused = false;
const held = [];

const writeLine = (fileDay, line) => {
  if (paused) held.push({ fileDay, line });
  else getStream(fileDay).write(line);
};

// Runs fn with writes paused and the file closed, so fn can safely rewrite the file.
const withPausedWrites = async (fn) => {
  paused = true;
  try {
    await closeStream();
    return await fn();
  } finally {
    paused = false;
    for (const { fileDay, line } of held.splice(0)) writeLine(fileDay, line);
  }
};

// entry.at (Date/ISO string) sets the entry's time; defaults to now.
const writeEntry = (entry) => {
  try {
    const at = entry.at ? new Date(entry.at) : new Date();
    const { fileDay, date, time } = dateParts(Number.isNaN(at.getTime()) ? new Date() : at);
    const { at: _ignored, ...rest } = entry;
    writeLine(fileDay, JSON.stringify({ date, time, ...rest }) + "\n");
  } catch (err) {
    console.error("[DAILY LOG] failed to write entry:", err.message);
  }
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

module.exports = {
  writeEntry,
  redact,
  dateParts,
  logFileName,
  logFilePath,
  closeStream,
  withPausedWrites,
  BOOT_FILE_DAY,
  BOOT_FILE_EXISTED,
};

"use strict";

const fs = require("fs");
const cron = require("node-cron");
const dailyLog = require("./dailyLog");
const { uploadLogFile, downloadLogFile } = require("./fileServerClient");

// Keeps the day's log file (logs/DD-MM-YYYY-logs.txt) safe on the file server as
// uploads/logs/DD-MM-YYYY-logs.txt, so a pod restart does not lose it:
//
//   • every 15 min, and at 23:55  → upload today's file (replaces the previous copy)
//   • 00:05                       → upload yesterday's file once more, with its last minutes
//   • on shutdown (SIGTERM/SIGINT) → upload today's file before exiting
//   • on startup in a fresh pod    → download today's copy and merge it back in front of the
//                                    entries written since the restart, so the day continues
//
// Until that restore has succeeded (or the file server confirms there is no copy yet), uploads
// of that day are held back, so a short post-restart file never overwrites the fuller copy.

const TIMEZONE = process.env.API_LOG_TIMEZONE || "Asia/Kolkata";
const PERIODIC = process.env.LOG_UPLOAD_CRON || "*/15 * * * *";
const RESTORE_RETRY_MS = 60 * 1000;
const SHUTDOWN_UPLOAD_TIMEOUT_MS = 20 * 1000; // inside Kubernetes' default 30 s grace period

const ENABLED = () => process.env.LOG_UPLOAD_ENABLED !== "false";

// Days (DD-MM-YYYY) whose local file started empty after a restart and still needs the
// file server's copy merged in.
const needsRestore = new Set();

// Uploads and restores run one at a time.
let chain = Promise.resolve();
const serial = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

const dayKey = (date) => dailyLog.dateParts(date).fileDay;

// Downloads the file server's copy of the day and puts it in front of the local entries.
const restoreLogFile = async (date) => {
  const day = dayKey(date);
  if (!needsRestore.has(day)) return true;
  const filename = dailyLog.logFileName(date);

  let serverCopy;
  try {
    serverCopy = await downloadLogFile(filename);
  } catch (err) {
    console.error(`[LOG UPLOAD] could not fetch ${filename} from the file server to restore it:`, err.message);
    return false;
  }

  if (serverCopy && serverCopy.length) {
    try {
      await dailyLog.withPausedWrites(async () => {
        const filePath = dailyLog.logFilePath(date);
        const local = fs.existsSync(filePath) ? await fs.promises.readFile(filePath) : Buffer.alloc(0);
        const joiner = serverCopy[serverCopy.length - 1] === 0x0a ? Buffer.alloc(0) : Buffer.from("\n");
        const tmp = `${filePath}.restore`;
        await fs.promises.writeFile(tmp, Buffer.concat([serverCopy, joiner, local]));
        await fs.promises.rename(tmp, filePath);
      });
    } catch (err) {
      console.error(`[LOG UPLOAD] could not merge restored ${filename} into the local file:`, err.message);
      return false;
    }
    console.log(`[LOG UPLOAD] restored ${filename} from the file server (${serverCopy.length} bytes)`);
  }
  needsRestore.delete(day);
  return true;
};

const uploadDay = async (date) => {
  const filename = dailyLog.logFileName(date);
  if (!(await restoreLogFile(date))) {
    console.warn(`[LOG UPLOAD] skipped ${filename}: its earlier copy is not restored yet (would be overwritten)`);
    return null;
  }
  const filePath = dailyLog.logFilePath(date);
  if (!fs.existsSync(filePath)) return null;
  const { size } = await fs.promises.stat(filePath);
  if (!size) return null;
  try {
    const storedPath = await uploadLogFile(filePath, filename, size);
    console.log(`[LOG UPLOAD] uploaded ${filename} (${size} bytes) -> ${storedPath}`);
    return storedPath;
  } catch (err) {
    const status = err.response?.status ? ` (HTTP ${err.response.status})` : "";
    const detail = err.response?.data?.error ? ` — ${err.response.data.error}` : "";
    console.error(`[LOG UPLOAD] upload of ${filename} failed${status}${detail}:`, err.message);
    return null;
  }
};

const uploadToday = () => serial(() => uploadDay(new Date()));
const uploadYesterday = () => serial(() => uploadDay(new Date(Date.now() - 24 * 60 * 60 * 1000)));

// Retries restoring the day the process started on until it succeeds.
const keepTryingRestore = (bootDate) => {
  serial(() => restoreLogFile(bootDate)).then((ok) => {
    if (!ok) setTimeout(() => keepTryingRestore(bootDate), RESTORE_RETRY_MS).unref();
  });
};

let shuttingDown = false;
const onShutdown = (signal, exitCode) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[LOG UPLOAD] ${signal} received — uploading today's log before exit`);
  const done = () => process.exit(exitCode);
  setTimeout(done, SHUTDOWN_UPLOAD_TIMEOUT_MS).unref();
  dailyLog.closeStream()
    .then(() => uploadToday())
    .catch((err) => console.error("[LOG UPLOAD] shutdown upload failed:", err.message))
    .finally(done);
};

const startLogUploadSchedule = () => {
  if (!ENABLED()) return;

  if (!dailyLog.BOOT_FILE_EXISTED) {
    needsRestore.add(dailyLog.BOOT_FILE_DAY);
    keepTryingRestore(new Date());
  }

  const opts = { timezone: TIMEZONE };
  cron.schedule(PERIODIC, () => { uploadToday(); }, opts);
  cron.schedule("55 23 * * *", () => { uploadToday(); }, opts);
  cron.schedule("5 0 * * *", () => { uploadYesterday(); }, opts);

  process.once("SIGTERM", () => onShutdown("SIGTERM", 143));
  process.once("SIGINT", () => onShutdown("SIGINT", 130));

  console.log(`[LOG UPLOAD] log upload scheduled: "${PERIODIC}", 23:55, 00:05 (yesterday), and on shutdown (${TIMEZONE})`);
};

module.exports = { startLogUploadSchedule, uploadToday, uploadYesterday };

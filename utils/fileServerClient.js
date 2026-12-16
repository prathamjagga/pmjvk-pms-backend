"use strict";

/**
 * Client for the file-server microservice (pms-fileserver-ms).
 *
 * Upload: multipart POST {FILE_SERVER_URL}/uploadFiles with `location` + `keys`
 * (sent BEFORE the file so the server can build the folder). The file is stored at
 * uploads/<location>/<keys...>/<name> and the server returns "/uploads/...".
 *
 * Fetch: the file server serves its uploads folder at {FILE_FETCH_URL}/uploads/...
 * FILE_FETCH_URL defaults to the origin of FILE_SERVER_URL
 * (http://10.212.201.148:80/api/attachment/ -> http://10.212.201.148:80).
 */
const axios = require("axios");
const FormData = require("form-data");
const path = require("path");
const fs = require("fs");

// Read per call so the value is picked up whenever dotenv loads.
const envUrl = (name) => String(process.env[name] || "").trim().replace(/\/+$/, "");

const getFileServerUrl = () => envUrl("FILE_SERVER_URL");

const fileServerErrorDetail = (error) => {
  const status = error.response?.status;
  const data = error.response?.data;
  let detail = error.message || "Failed to upload file to file server";
  if (typeof data === "string" && data.trim()) {
    const text = data.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (text) detail = text;
  } else if (data && typeof data === "object") {
    detail = data.error || data.message || data.statusMessage || JSON.stringify(data);
  }
  return status ? `File server responded ${status}: ${detail}` : detail;
};

const getFileFetchUrl = () => {
  const explicit = envUrl("FILE_FETCH_URL");
  if (explicit) return explicit;
  const uploadUrl = getFileServerUrl();
  if (!uploadUrl) return "";
  try {
    return new URL(uploadUrl).origin;
  } catch {
    return "";
  }
};

/**
 * Uploads one in-memory multer file ({ buffer, originalname, mimetype, fieldname }).
 * The file server saves under the given filename verbatim, so a unique name is
 * generated here to avoid overwrites.
 * Returns the stored path, e.g. /uploads/tpqc/2026/11/169...jpg
 */
async function uploadFile(file, { location, keys = [] }) {
  const FILE_SERVER_URL = getFileServerUrl();
  if (!FILE_SERVER_URL) throw new Error("FILE_SERVER_URL is not configured");
  if (!file?.buffer) throw new Error("File buffer is missing");

  const ext = path.extname(file.originalname || "").toLowerCase();
  const storedName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;

  const form = new FormData();
  form.append("location", location);
  form.append("keys", JSON.stringify(keys.map(String))); // must be BEFORE file fields
  form.append(file.fieldname || "file", file.buffer, {
    filename: storedName,
    contentType: file.mimetype || "application/octet-stream",
  });

  let uploaded;
  try {
    const response = await axios.post(`${FILE_SERVER_URL}/uploadFiles`, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 60000,
    });
    uploaded = response.data?.files?.[0];
  } catch (error) {
    const detail = fileServerErrorDetail(error);
    console.error("fileServerClient: upload failed:", detail);
    throw new Error(detail);
  }

  if (!uploaded?.path) throw new Error("File server did not return a path for the uploaded file");
  return uploaded.path;
}

// ─── Daily log files (uploads/logs/DD-MM-YYYY-logs.txt) ──────────────────────
// Key-protected file server routes (larger size limit than normal uploads; the files are not
// downloadable by URL). FILE_SERVER_LOG_KEY must equal the file server's LOG_FILE_KEY.
const logKeyHeader = () => {
  const key = String(process.env.FILE_SERVER_LOG_KEY || "").trim();
  if (!key) throw new Error("FILE_SERVER_LOG_KEY is not configured");
  return { "x-log-key": key };
};

/**
 * Uploads a local log file (streamed, up to `size` bytes) as uploads/logs/<filename>,
 * replacing any existing copy. Returns the stored path.
 */
async function uploadLogFile(filePath, filename, size) {
  const FILE_SERVER_URL = getFileServerUrl();
  if (!FILE_SERVER_URL) throw new Error("FILE_SERVER_URL is not configured");

  const form = new FormData();
  // Read only the first `size` bytes: lines appended while uploading go in the next upload.
  form.append("file", fs.createReadStream(filePath, { start: 0, end: Math.max(size - 1, 0) }), {
    filename,
    contentType: "text/plain",
    knownLength: size,
  });

  const response = await axios.post(`${FILE_SERVER_URL}/uploadLogFile`, form, {
    headers: { ...form.getHeaders(), ...logKeyHeader() },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    timeout: 10 * 60 * 1000,
  });
  const uploaded = response.data?.files?.[0];
  if (!uploaded?.path) throw new Error("File server did not return a path for the uploaded log file");
  return uploaded.path;
}

/**
 * Downloads uploads/logs/<filename>. Returns a Buffer, or null if it is not on the file server.
 * Throws on any other failure (so callers can tell "not there" from "couldn't check").
 */
async function downloadLogFile(filename) {
  const FILE_SERVER_URL = getFileServerUrl();
  if (!FILE_SERVER_URL) throw new Error("FILE_SERVER_URL is not configured");
  try {
    const response = await axios.get(`${FILE_SERVER_URL}/logFile/${encodeURIComponent(filename)}`, {
      headers: logKeyHeader(),
      responseType: "arraybuffer",
      maxContentLength: Infinity,
      timeout: 10 * 60 * 1000,
    });
    return Buffer.from(response.data);
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw error;
  }
}

/**
 * Turns any stored path form into the part after "uploads/":
 * "/uploads/a/b.pdf", "uploads\\a\\b.pdf", "C:\\...\\uploads\\a\\b.pdf" -> "a/b.pdf".
 * Returns null for paths outside uploads or containing traversal.
 */
function toUploadsRelative(storedPath) {
  const normalized = String(storedPath || "").replace(/\\/g, "/");
  const idx = normalized.indexOf("uploads/");
  if (idx === -1) return null;
  const rel = normalized.substring(idx + "uploads/".length).split("?")[0];
  if (!rel || rel.includes("\0") || rel.split("/").includes("..")) return null;
  return rel;
}

const fileServerUrlFor = (relativePath) =>
  `${getFileFetchUrl()}/uploads/${relativePath.split("/").map(encodeURIComponent).join("/")}`;

/**
 * Streams a file from the file server. Returns null when it does not exist there.
 */
async function getFileStream(relativePath) {
  if (!getFileFetchUrl()) throw new Error("FILE_FETCH_URL / FILE_SERVER_URL is not configured");
  try {
    const response = await axios.get(fileServerUrlFor(relativePath), {
      responseType: "stream",
      timeout: 60000,
    });
    return {
      stream: response.data,
      contentType: response.headers["content-type"] || null,
      contentLength: response.headers["content-length"] || null,
    };
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw error;
  }
}

/**
 * True when a stored file exists on the file server (this server's disk is not checked).
 */
async function storedFileExists(storedPath) {
  const rel = toUploadsRelative(storedPath);
  if (!rel) return false;

  if (!getFileFetchUrl()) return false;
  try {
    await axios.head(fileServerUrlFor(rel), { timeout: 15000 });
    return true;
  } catch (error) {
    if (error.response?.status === 404) return false;
    throw error;
  }
}

module.exports = {
  uploadFile,
  uploadLogFile,
  downloadLogFile,
  getFileStream,
  storedFileExists,
  toUploadsRelative,
};

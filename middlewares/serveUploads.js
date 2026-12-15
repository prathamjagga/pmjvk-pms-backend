"use strict";

// UC reconciliation documents and local questionnaire uploads are served from
// UPLOAD_PATH; production uploads stream from the file server.

const fs = require("fs");
const path = require("path");
const fileServerClient = require("../utils/fileServerClient");

const isLocalEnvironment = () =>
  ["local", "development", "test"].includes(
    String(process.env.NODE_ENV || "development").toLowerCase()
  );

const getLocalUploadPath = (relativePath, prefix) => {
  if (!relativePath.startsWith(prefix)) return null;

  const uploadRoot = path.resolve(
    process.cwd(),
    process.env.UPLOAD_PATH || "./uploads"
  );
  const localPath = path.resolve(uploadRoot, relativePath);
  const relativeToRoot = path.relative(uploadRoot, localPath);

  if (
    !relativeToRoot ||
    relativeToRoot === ".." ||
    relativeToRoot.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeToRoot)
  ) {
    return null;
  }

  return localPath;
};

const getLocalUcDocumentPath = (relativePath) => {
  return getLocalUploadPath(relativePath, "uc-reconciliation/");
};

const getLocalDmwoAssetVerificationPath = (relativePath) => {
  if (!isLocalEnvironment()) return null;
  return getLocalUploadPath(relativePath, "dmwo-asset-verification/");
};

const getLocalCpoCnoFieldVisitPath = (relativePath) => {
  if (!isLocalEnvironment()) return null;
  return getLocalUploadPath(relativePath, "cpo-cno-field-visit/");
};

const getLocalCpoCnoSopPath = (relativePath) => {
  if (!isLocalEnvironment()) return null;
  return getLocalUploadPath(relativePath, "cpo-cno-sop/");
};

const serveLocalUpload = async (req, res, localPath, label) => {
  try {
    const stats = await fs.promises.stat(localPath);
    if (!stats.isFile()) {
      return res.status(404).json({ statusCode: "404", statusMessage: "File not found" });
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "attachment");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", stats.size);
    res.setHeader("Cache-Control", "private, no-store");

    if (req.method === "HEAD") return res.status(200).end();

    const stream = fs.createReadStream(localPath);
    stream.on("error", (err) => {
      console.error(`[uploads] ${label} stream error:`, err.message);
      res.destroy(err);
    });
    return stream.pipe(res);
  } catch (error) {
    if (error.code === "ENOENT") {
      return res.status(404).json({ statusCode: "404", statusMessage: "File not found" });
    }
    console.error(`[uploads] ${label} read failed:`, error.message);
    return res.status(500).json({ statusCode: "500", statusMessage: "Could not read the file." });
  }
};

const serveFromFileServer = async (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();

  let rel;
  try {
    rel = fileServerClient.toUploadsRelative(`uploads${decodeURIComponent(req.path)}`);
  } catch {
    rel = null; // malformed %-encoding
  }
  if (!rel) return res.status(400).json({ statusCode: "400", statusMessage: "Invalid file path" });
  // Daily API/DB logs (uploads/logs/) hold request bodies and personal data — never served publicly.
  if (/^logs(\/|$)/i.test(rel)) return res.status(404).json({ statusCode: "404", statusMessage: "File not found" });

  if (rel.startsWith("dmwo-asset-verification/") && isLocalEnvironment()) {
    const localPath = getLocalDmwoAssetVerificationPath(rel);
    if (!localPath) {
      return res.status(400).json({ statusCode: "400", statusMessage: "Invalid file path" });
    }
    return serveLocalUpload(req, res, localPath, "local DMWO asset verification file");
  }

  if (rel.startsWith("cpo-cno-field-visit/") && isLocalEnvironment()) {
    const localPath = getLocalCpoCnoFieldVisitPath(rel);
    if (!localPath) {
      return res.status(400).json({ statusCode: "400", statusMessage: "Invalid file path" });
    }
    return serveLocalUpload(req, res, localPath, "local CPO/CNO field visit file");
  }

  if (rel.startsWith("cpo-cno-sop/") && isLocalEnvironment()) {
    const localPath = getLocalCpoCnoSopPath(rel);
    if (!localPath) {
      return res.status(400).json({ statusCode: "400", statusMessage: "Invalid file path" });
    }
    return serveLocalUpload(req, res, localPath, "local CPO SOP PDF");
  }

  const localUcDocumentPath = getLocalUcDocumentPath(rel);
  if (rel.startsWith("uc-reconciliation/")) {
    if (!localUcDocumentPath) {
      return res.status(400).json({ statusCode: "400", statusMessage: "Invalid file path" });
    }
    return serveLocalUpload(req, res, localUcDocumentPath, "local UC document");
  }

  try {
    const file = await fileServerClient.getFileStream(rel);
    if (!file) return res.status(404).json({ statusCode: "404", statusMessage: "File not found" });

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "attachment");
    if (file.contentType) res.setHeader("Content-Type", file.contentType);
    if (file.contentLength) res.setHeader("Content-Length", file.contentLength);

    if (req.method === "HEAD") {
      file.stream.destroy();
      return res.status(200).end();
    }

    file.stream.on("error", (err) => {
      console.error("[uploads] file server stream error:", err.message);
      res.destroy(err);
    });
    return file.stream.pipe(res);
  } catch (err) {
    console.error("[uploads] file server fetch failed:", err.message);
    return res.status(502).json({ statusCode: "502", statusMessage: "Could not fetch the file. Please try again." });
  }
};

module.exports = { serveFromFileServer };

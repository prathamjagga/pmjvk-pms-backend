"use strict";

// Serves /uploads/* by streaming from the file-server microservice only.
// This server's disk is never read: a file is available only if it is on the file server.
// Sets force-download + nosniff headers so browsers never render uploaded content.

const fileServerClient = require("../utils/fileServerClient");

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

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const { serveFromFileServer } = require("../middlewares/serveUploads");

test("UC documents are served from UPLOAD_PATH without file-server configuration", async (t) => {
  const previousUploadPath = process.env.UPLOAD_PATH;
  const uploadPath = await fs.mkdtemp(path.join(os.tmpdir(), "uc-documents-"));
  process.env.UPLOAD_PATH = uploadPath;

  t.after(async () => {
    if (previousUploadPath === undefined) {
      delete process.env.UPLOAD_PATH;
    } else {
      process.env.UPLOAD_PATH = previousUploadPath;
    }
    await fs.rm(uploadPath, { recursive: true, force: true });
  });

  const relativePath = path.join(
    "uc-reconciliation",
    "2026",
    "12",
    "test-document.pdf"
  );
  const contents = Buffer.from("local UC document");
  const filePath = path.join(uploadPath, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, contents);

  const app = express();
  app.use("/uploads", serveFromFileServer);
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () => resolve(listeningServer));
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));

  const url = `http://127.0.0.1:${server.address().port}/uploads/${relativePath
    .split(path.sep)
    .join("/")}`;
  const response = await fetch(url);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-disposition"), "attachment");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), contents);

  const headResponse = await fetch(url, { method: "HEAD" });
  assert.equal(headResponse.status, 200);
  assert.equal(headResponse.headers.get("content-length"), String(contents.length));
});

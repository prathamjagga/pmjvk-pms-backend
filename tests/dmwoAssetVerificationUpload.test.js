"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const fileServerClient = require("../utils/fileServerClient");
const { getDmwoAssetVerificationUpload } = require("../middlewares/uploadFiles");
const { serveFromFileServer } = require("../middlewares/serveUploads");
const verificationController = require("../controllers/dmwoAssetVerificationController");
const verificationService = require("../services/dmwoAssetVerificationService");
const db = require("../models");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWQAAAABJRU5ErkJggg==",
  "base64"
);

const startServer = async (app, t) => {
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, "127.0.0.1", () =>
      resolve(listeningServer)
    );
  });
  t.after(
    () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      })
  );
  return `http://127.0.0.1:${server.address().port}`;
};

const makeUploadForm = () => {
  const form = new FormData();
  form.set("assessment", '[{"questionId":"handover","answer":"YES"}]');
  form.set("file", new Blob([png], { type: "image/png" }), "handover.png");
  return form;
};

test("Yes, its photo, and date can be submitted in one draft request", async (t) => {
  const originalSaveAnswer = verificationService.saveAssetVerificationAnswer;
  let savedPayload;
  verificationService.saveAssetVerificationAnswer = async (payload) => {
    savedPayload = payload;
    return payload;
  };
  t.after(() => {
    verificationService.saveAssetVerificationAnswer = originalSaveAnswer;
  });

  const res = {
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    },
  };
  await verificationController.saveAnswer(
    {
      protocol: "http",
      get: () => "localhost:3000",
      query: { unitId: "unit-1" },
      body: {
        assessment:
          '[{"questionId":"handover","answer":"YES"},{"questionId":"handover_yes_date","answer":"2026-12-01"}]',
      },
      files: {
        file: [
          {
            path: "/uploads/dmwo-asset-verification/handover.png",
            mimetype: "image/png",
          },
        ],
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(savedPayload.questionId, "handover");
  assert.equal(savedPayload.answer, "YES");
  assert.deepEqual(
    savedPayload.additionalAnswers.map(({ questionId }) => questionId).sort(),
    ["handover_yes_date", "handover_yes_photo"]
  );
  assert.equal(
    savedPayload.additionalAnswers.find(
      ({ questionId }) => questionId === "handover_yes_photo"
    ).answer,
    "http://localhost:3000/uploads/dmwo-asset-verification/handover.png"
  );
});

test("Yes path accepts uploaded file URL without multipart file", async (t) => {
  const originalSaveAnswer = verificationService.saveAssetVerificationAnswer;
  let savedPayload;
  verificationService.saveAssetVerificationAnswer = async (payload) => {
    savedPayload = payload;
    return payload;
  };
  t.after(() => {
    verificationService.saveAssetVerificationAnswer = originalSaveAnswer;
  });

  const res = {
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    },
  };
  const photoUrl =
    "http://localhost:3000/uploads/files/2026/03/handover.png";
  await verificationController.saveAnswer(
    {
      query: { unitId: "unit-1" },
      body: {
        assessment: JSON.stringify([
          { questionId: "handover", answer: "YES" },
          { questionId: "handover_yes_photo", answer: photoUrl },
          { questionId: "handover_yes_date", answer: "2026-12-01" },
        ]),
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(savedPayload.answer, "YES");
  assert.equal(
    savedPayload.additionalAnswers.find(
      ({ questionId }) => questionId === "handover_yes_photo"
    ).answer,
    photoUrl
  );
});

test("verification responses expose answers only on their question entries", async (t) => {
  const originalUnitFindOne = db.projectUnitDetails.findOne;
  const originalVerificationFindOne = db.dmwoAssetVerifications.findOne;
  db.projectUnitDetails.findOne = async () => ({
    Id: "unit-1",
    unitCost: 500,
  });
  db.dmwoAssetVerifications.findOne = async () => ({
    unitId: "unit-1",
    status: "DRAFT",
    answers: {
      handover: "YES",
      handover_yes_photo: "/uploads/dmwo-asset-verification/handover.png",
      handover_yes_date: "2026-12-01",
    },
  });
  t.after(() => {
    db.projectUnitDetails.findOne = originalUnitFindOne;
    db.dmwoAssetVerifications.findOne = originalVerificationFindOne;
  });

  const response = await verificationService.getAssetVerification("unit-1");

  assert.equal(Object.hasOwn(response, "answers"), false);
  assert.equal(
    response.questions.find(
      ({ questionId }) => questionId === "handover_yes_date"
    ).answer,
    "2026-12-01"
  );
});

test("local DMWO uploads are stored and served from UPLOAD_PATH", async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousUploadPath = process.env.UPLOAD_PATH;
  const uploadPath = await fs.mkdtemp(path.join(os.tmpdir(), "dmwo-uploads-"));
  process.env.NODE_ENV = "local";
  process.env.UPLOAD_PATH = uploadPath;

  t.after(async () => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousUploadPath === undefined) delete process.env.UPLOAD_PATH;
    else process.env.UPLOAD_PATH = previousUploadPath;
    await fs.rm(uploadPath, { recursive: true, force: true });
  });

  const app = express();
  app.post("/draft", getDmwoAssetVerificationUpload(), (req, res) =>
    res.json({ path: req.files.file[0].path })
  );
  app.use("/uploads", serveFromFileServer);
  const baseUrl = await startServer(app, t);

  const response = await fetch(`${baseUrl}/draft`, {
    method: "POST",
    body: makeUploadForm(),
  });
  assert.equal(response.status, 200);
  const { path: storedPath } = await response.json();
  assert.match(storedPath, /^\/uploads\/dmwo-asset-verification\/\d{4}\/\d{2}\//);

  const localPath = path.join(uploadPath, storedPath.slice("/uploads/".length));
  assert.deepEqual(await fs.readFile(localPath), png);

  const download = await fetch(`${baseUrl}${storedPath}`);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("content-disposition"), "attachment");
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), png);
});

test("live DMWO uploads continue to use the file server", async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  const originalUploadFile = fileServerClient.uploadFile;
  let uploadedLocation;
  process.env.NODE_ENV = "production";
  fileServerClient.uploadFile = async (file, options) => {
    uploadedLocation = options.location;
    return `/uploads/${options.location}/${file.originalname}`;
  };

  t.after(() => {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    fileServerClient.uploadFile = originalUploadFile;
  });

  const app = express();
  app.post("/draft", getDmwoAssetVerificationUpload(), (req, res) =>
    res.json({ path: req.files.file[0].path })
  );
  const baseUrl = await startServer(app, t);

  const response = await fetch(`${baseUrl}/draft`, {
    method: "POST",
    body: makeUploadForm(),
  });

  assert.equal(response.status, 200);
  assert.equal(uploadedLocation, "dmwo-asset-verification");
  assert.equal(
    (await response.json()).path,
    "/uploads/dmwo-asset-verification/handover.png"
  );
});

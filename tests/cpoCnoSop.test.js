"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { Readable, Writable } = require("node:stream");
const db = require("../models");
const fileServerClient = require("../utils/fileServerClient");
const cpoSopService = require("../services/cpoCnoSopService");
const appController = require("../controllers/cpoCnoAppQuestionnaireController");
const requireAdminRole = require("../middlewares/requireAdminRole");

const pdfFile = () => ({
    buffer: Buffer.from("%PDF-1.7\nvalid pdf header"),
    originalname: "sop.pdf",
    mimetype: "application/pdf",
    fieldname: "file",
});

test("admin middleware accepts Admin and Ministry Admin roles", async () => {
    const originalFindByPk = db.users.findByPk;
    db.users.findByPk = async () => ({
        isActive: true,
        role: { name: "standard-role", label: "Ministry Admin" },
    });
    const response = {
        status() {
            return this;
        },
        json() {
            return this;
        },
    };
    let nextCalled = false;
    try {
        await requireAdminRole(
            { user: { userId: "admin-1" } },
            response,
            () => {
                nextCalled = true;
            }
        );
    } finally {
        db.users.findByPk = originalFindByPk;
    }
    assert.equal(nextCalled, true);
});

test("admin middleware rejects other roles", async () => {
    const originalFindByPk = db.users.findByPk;
    db.users.findByPk = async () => ({
        isActive: true,
        role: { name: "cpo", label: "CPO" },
    });
    let statusCode;
    let body;
    const response = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(payload) {
            body = payload;
            return this;
        },
    };
    try {
        await requireAdminRole(
            { user: { userId: "officer-1" } },
            response,
            () => assert.fail("next should not be called for non-admin")
        );
    } finally {
        db.users.findByPk = originalFindByPk;
    }
    assert.equal(statusCode, 403);
    assert.equal(body.success, false);
});

test("SOP upload stores only the canonical file-server path", async () => {
    const originalUploadFile = fileServerClient.uploadFile;
    const originalUpsert = db.cpoCnoSopDocuments.upsert;
    const originalFindByPk = db.cpoCnoSopDocuments.findByPk;
    const originalNodeEnv = process.env.NODE_ENV;
    let savedValues;
    process.env.NODE_ENV = "production";
    fileServerClient.uploadFile = async (file, options) => {
        assert.equal(file.mimetype, "application/pdf");
        assert.equal(options.location, "cpo-cno-sop");
        assert.equal(options.keys.length, 2);
        return "https://files.example.test/uploads/cpo-cno-sop/2026/12/sop.pdf?download=1";
    };
    db.cpoCnoSopDocuments.upsert = async (values) => {
        savedValues = values;
    };
    db.cpoCnoSopDocuments.findByPk = async () => ({
        filePath: savedValues.filePath,
        updatedAt: new Date("2026-12-15T00:00:00.000Z"),
    });
    try {
        const result = await cpoSopService.uploadCpoSop(pdfFile(), "admin-1");
        assert.equal(
            savedValues.filePath,
            "/uploads/cpo-cno-sop/2026/12/sop.pdf"
        );
        assert.equal(result.path, savedValues.filePath);
        assert.equal(savedValues.uploadedBy, "admin-1");
    } finally {
        fileServerClient.uploadFile = originalUploadFile;
        db.cpoCnoSopDocuments.upsert = originalUpsert;
        db.cpoCnoSopDocuments.findByPk = originalFindByPk;
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
    }
});

test("local SOP upload writes under UPLOAD_PATH without contacting the file server", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalUploadPath = process.env.UPLOAD_PATH;
    const originalUploadFile = fileServerClient.uploadFile;
    const originalMkdir = fs.promises.mkdir;
    const originalWriteFile = fs.promises.writeFile;
    const originalUpsert = db.cpoCnoSopDocuments.upsert;
    const originalFindByPk = db.cpoCnoSopDocuments.findByPk;
    let savedValues;
    let writtenFile;
    process.env.NODE_ENV = "local";
    process.env.UPLOAD_PATH = "sop-upload-test";
    fileServerClient.uploadFile = async () => {
        assert.fail("local uploads must not contact the file server");
    };
    fs.promises.mkdir = async () => {};
    fs.promises.writeFile = async (filePath, buffer, options) => {
        writtenFile = { filePath, buffer, options };
    };
    db.cpoCnoSopDocuments.upsert = async (values) => {
        savedValues = values;
    };
    db.cpoCnoSopDocuments.findByPk = async () => ({
        filePath: savedValues.filePath,
        updatedAt: new Date("2026-12-15T00:00:00.000Z"),
    });

    try {
        const result = await cpoSopService.uploadCpoSop(pdfFile(), "admin-1");
        const expectedRoot = path.resolve(process.cwd(), "sop-upload-test");
        assert.match(
            result.path,
            /^\/uploads\/cpo-cno-sop\/\d{4}\/\d{2}\/\d+-[0-9a-f-]+\.pdf$/
        );
        assert.equal(savedValues.filePath, result.path);
        assert.equal(
            writtenFile.filePath.startsWith(expectedRoot + path.sep),
            true
        );
        assert.deepEqual(writtenFile.buffer, pdfFile().buffer);
        assert.equal(writtenFile.options.flag, "wx");
    } finally {
        fileServerClient.uploadFile = originalUploadFile;
        fs.promises.mkdir = originalMkdir;
        fs.promises.writeFile = originalWriteFile;
        db.cpoCnoSopDocuments.upsert = originalUpsert;
        db.cpoCnoSopDocuments.findByPk = originalFindByPk;
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        if (originalUploadPath === undefined) delete process.env.UPLOAD_PATH;
        else process.env.UPLOAD_PATH = originalUploadPath;
    }
});

test("SOP upload rejects invalid PDF content before contacting the file server", async () => {
    const originalUploadFile = fileServerClient.uploadFile;
    fileServerClient.uploadFile = async () => {
        assert.fail("invalid PDF content must not be uploaded");
    };
    try {
        await assert.rejects(
            cpoSopService.uploadCpoSop(
                { ...pdfFile(), buffer: Buffer.from("not a pdf") },
                "admin-1"
            ),
            { statusCode: 400, message: "Uploaded file is not a valid PDF" }
        );
    } finally {
        fileServerClient.uploadFile = originalUploadFile;
    }
});

test("SOP path endpoint returns the persisted file-server path", async () => {
    const originalGetCpoSopDocument = cpoSopService.getCpoSopDocument;
    cpoSopService.getCpoSopDocument = async () => ({
        filePath: "/uploads/cpo-cno-sop/2026/12/sop.pdf",
        updatedAt: new Date("2026-12-15T00:00:00.000Z"),
    });
    let body;
    const response = {
        status(code) {
            assert.equal(code, 200);
            return this;
        },
        json(payload) {
            body = payload;
            return this;
        },
    };
    try {
        await appController.getCpoSopPath({}, response);
    } finally {
        cpoSopService.getCpoSopDocument = originalGetCpoSopDocument;
    }
    assert.equal(body.success, true);
    assert.equal(body.data.path, "/uploads/cpo-cno-sop/2026/12/sop.pdf");
});

test("SOP view streams the uploaded file from the file server", async () => {
    const originalGetCpoSopDocument = cpoSopService.getCpoSopDocument;
    const originalGetFileStream = fileServerClient.getFileStream;
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const pdfContent = Buffer.from("%PDF-1.7\nstored SOP");
    cpoSopService.getCpoSopDocument = async () => ({
        filePath: "/uploads/cpo-cno-sop/2026/12/sop.pdf",
    });
    fileServerClient.getFileStream = async (relativePath) => {
        assert.equal(relativePath, "cpo-cno-sop/2026/12/sop.pdf");
        return {
            stream: Readable.from([pdfContent]),
            contentLength: String(pdfContent.length),
        };
    };

    const chunks = [];
    const response = new Writable({
        write(chunk, encoding, callback) {
            chunks.push(Buffer.from(chunk));
            callback();
        },
    });
    response.headers = {};
    response.setHeader = (name, value) => {
        response.headers[name] = value;
    };
    response.headersSent = false;
    const finished = new Promise((resolve, reject) => {
        response.once("finish", resolve);
        response.once("error", reject);
    });
    try {
        await appController.viewCpoSop({}, response);
        await finished;
    } finally {
        cpoSopService.getCpoSopDocument = originalGetCpoSopDocument;
        fileServerClient.getFileStream = originalGetFileStream;
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
    }
    assert.deepEqual(Buffer.concat(chunks), pdfContent);
    assert.match(response.headers["Content-Disposition"], /^inline;/);
    assert.equal(response.headers["Content-Type"], "application/pdf");
});

test("local SOP view serves the upload from UPLOAD_PATH", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalUploadPath = process.env.UPLOAD_PATH;
    const originalGetCpoSopDocument = cpoSopService.getCpoSopDocument;
    process.env.NODE_ENV = "local";
    process.env.UPLOAD_PATH = "sop-view-test";
    cpoSopService.getCpoSopDocument = async () => ({
        filePath: "/uploads/cpo-cno-sop/2026/12/sop.pdf",
    });
    const calls = [];
    const response = {
        sendFile(filePath, options) {
            calls.push({ filePath, options });
            return this;
        },
    };
    try {
        await appController.viewCpoSop({}, response);
    } finally {
        cpoSopService.getCpoSopDocument = originalGetCpoSopDocument;
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        if (originalUploadPath === undefined) delete process.env.UPLOAD_PATH;
        else process.env.UPLOAD_PATH = originalUploadPath;
    }
    assert.equal(
        calls[0].filePath,
        path.resolve(
            process.cwd(),
            "sop-view-test",
            "cpo-cno-sop",
            "2026",
            "12",
            "sop.pdf"
        )
    );
    assert.match(calls[0].options.headers["Content-Disposition"], /^inline;/);
});

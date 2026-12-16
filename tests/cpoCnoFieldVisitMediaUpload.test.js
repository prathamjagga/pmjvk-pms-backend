"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const fileServerClient = require("../utils/fileServerClient");
const uploadMedia = require("../middlewares/cpoCnoFieldVisitMediaUpload");
const { serveFromFileServer } = require("../middlewares/serveUploads");

const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWQAAAABJRU5ErkJggg==",
    "base64"
);

test("CPO/CNO media uploads to file server and keeps only its path", async (t) => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    t.after(() => {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
    });
    const originalUploadFile = fileServerClient.uploadFile;
    let uploadedBuffer;
    let uploadOptions;
    fileServerClient.uploadFile = async (file, options) => {
        uploadedBuffer = file.buffer;
        uploadOptions = options;
        return "https://files.example.test/uploads/cpo-cno-field-visit/2026/12/photo.png?token=temporary";
    };
    t.after(() => {
        fileServerClient.uploadFile = originalUploadFile;
    });

    const tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "cpo-cno-media-upload-")
    );
    t.after(() => fs.rm(tempDir, { recursive: true, force: true }));
    const localPath = path.join(tempDir, "photo.png");
    await fs.writeFile(localPath, png);
    const req = {
        headers: {},
        files: [
            {
                path: localPath,
                originalname: "photo.png",
                mimetype: "image/png",
                fieldname: "media_construction_completed_photo",
            },
        ],
    };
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
    await new Promise((resolve, reject) => {
        uploadMedia(req, res, (error) => (error ? reject(error) : resolve()));
    });

    assert.deepEqual(uploadedBuffer, png);
    assert.equal(uploadOptions.location, "cpo-cno-field-visit");
    assert.deepEqual((uploadOptions.keys || []).length, 2);
    assert.equal(
        req.files[0].path,
        `/uploads/cpo-cno-field-visit/${uploadOptions.keys.join("/")}/photo.png`
    );
    assert.equal(req.files[0].questionKey, "construction_completed_photo");
    await assert.rejects(fs.access(localPath), { code: "ENOENT" });
});

test("CPO/CNO media reports missing file-server configuration", async (t) => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    t.after(() => {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
    });
    const originalUploadFile = fileServerClient.uploadFile;
    fileServerClient.uploadFile = async () => {
        throw new Error("FILE_SERVER_URL is not configured");
    };
    t.after(() => {
        fileServerClient.uploadFile = originalUploadFile;
    });

    const tempDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "cpo-cno-media-config-")
    );
    t.after(() => fs.rm(tempDir, { recursive: true, force: true }));
    const localPath = path.join(tempDir, "photo.png");
    await fs.writeFile(localPath, png);
    const req = {
        headers: {},
        files: [
            {
                path: localPath,
                originalname: "photo.png",
                mimetype: "image/png",
                fieldname: "media_construction_completed_photo",
            },
        ],
    };
    const res = {
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
    };

    await new Promise((resolve, reject) => {
        res.json = (body) => {
            res.body = body;
            resolve();
            return body;
        };
        uploadMedia(req, res, (error) => (error ? reject(error) : resolve()));
    });

    assert.equal(res.statusCode, 503);
    assert.match(res.body.message, /Set FILE_SERVER_URL/);
    await assert.rejects(fs.access(localPath), { code: "ENOENT" });
});

test("local CPO/CNO media stays in uploads and is served locally", async (t) => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "local";
    t.after(() => {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
    });
    const originalUploadFile = fileServerClient.uploadFile;
    fileServerClient.uploadFile = async () => {
        throw new Error("Local mode must not call the file server");
    };
    t.after(() => {
        fileServerClient.uploadFile = originalUploadFile;
    });

    const uploadRoot = path.resolve(
        process.cwd(),
        process.env.UPLOAD_PATH || "./uploads"
    );
    const testDir = path.join(
        uploadRoot,
        "cpo-cno-field-visit",
        `test-${process.pid}-${Date.now()}`
    );
    t.after(() => fs.rm(testDir, { recursive: true, force: true }));
    await fs.mkdir(testDir, { recursive: true });
    const localPath = path.join(testDir, "photo.png");
    await fs.writeFile(localPath, png);
    const req = {
        headers: {},
        files: [
            {
                path: localPath,
                originalname: "photo.png",
                mimetype: "image/png",
                fieldname: "media_construction_completed_photo",
            },
        ],
    };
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
    await new Promise((resolve, reject) => {
        uploadMedia(req, res, (error) => (error ? reject(error) : resolve()));
    });

    const relativePath = path
        .relative(uploadRoot, localPath)
        .split(path.sep)
        .join("/");
    assert.equal(req.files[0].path, `/uploads/${relativePath}`);
    assert.equal(req.files[0].localPath, localPath);
    assert.deepEqual(await fs.readFile(localPath), png);

    const serveResponse = {
        headers: {},
        setHeader(name, value) {
            this.headers[name] = value;
        },
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        end() {
            this.ended = true;
        },
        json(body) {
            this.body = body;
            return body;
        },
    };
    await serveFromFileServer(
        { method: "HEAD", path: `/${relativePath}` },
        serveResponse,
        () => assert.fail("Local CPO/CNO uploads must not use the file server")
    );
    assert.equal(serveResponse.statusCode, 200);
    assert.equal(serveResponse.ended, true);
});

test("web questionnaire accepts a valid signed-report PDF", async (t) => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalUploadPath = process.env.UPLOAD_PATH;
    process.env.NODE_ENV = "local";
    process.env.UPLOAD_PATH = path.join(
        "uploads",
        `cpo-cno-report-test-${process.pid}-${Date.now()}`
    );
    t.after(() => {
        if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalNodeEnv;
        if (originalUploadPath === undefined) delete process.env.UPLOAD_PATH;
        else process.env.UPLOAD_PATH = originalUploadPath;
    });

    const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_PATH);
    t.after(() =>
        fs.rm(uploadRoot, { recursive: true, force: true })
    );
    const pdf = Buffer.from("%PDF-1.7\nsigned report");
    const boundary = "signed-report-boundary";
    const requestBody = Buffer.concat([
        Buffer.from(
            `--${boundary}\r\n` +
                'Content-Disposition: form-data; name="media_signed_stamped_report"; filename="signed-report.pdf"\r\n' +
                "Content-Type: application/pdf\r\n\r\n"
        ),
        pdf,
        Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const runUpload = (allowCpoSignedReport) =>
        new Promise((resolve) => {
            const req = Readable.from([requestBody]);
            req.headers = {
                "content-type": `multipart/form-data; boundary=${boundary}`,
                "content-length": String(requestBody.length),
            };
            req.method = "POST";
            req.allowCpoSignedReport = allowCpoSignedReport;
            const res = {
                status(statusCode) {
                    this.statusCode = statusCode;
                    return this;
                },
                json(body) {
                    this.body = body;
                    resolve({ req, res: this });
                    return body;
                },
            };
            uploadMedia(req, res, (error) => resolve({ req, res, error }));
        });

    const accepted = await runUpload(true);
    assert.equal(accepted.error, undefined);
    assert.equal(accepted.req.files[0].questionKey, "signed_stamped_report");
    assert.equal(accepted.req.files[0].mediaType, "PDF");
    assert.equal(accepted.req.files[0].path.startsWith("/uploads/"), true);
    assert.equal(
        (await fs.readFile(accepted.req.files[0].localPath)).toString(),
        pdf.toString()
    );

    const rejected = await runUpload(false);
    assert.equal(rejected.res.statusCode, 400);
    assert.match(rejected.res.body.message, /supported image and video/);
});

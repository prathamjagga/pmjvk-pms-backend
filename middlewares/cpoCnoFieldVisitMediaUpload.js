"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const fileServerClient = require("../utils/fileServerClient");

const IMAGE_TYPES = new Map([
    [".jpg", "image/jpeg"],
    [".jpeg", "image/jpeg"],
    [".png", "image/png"],
    [".gif", "image/gif"],
    [".webp", "image/webp"],
]);
const VIDEO_TYPES = new Map([
    [".mp4", "video/mp4"],
    [".webm", "video/webm"],
    [".mov", "video/quicktime"],
]);
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_VIDEO_SIZE = 50 * 1024 * 1024;
const MAX_PDF_SIZE = 20 * 1024 * 1024;
const SIGNED_REPORT_FIELD = "media_signed_stamped_report";

const isLocalEnvironment = () =>
    ["local", "development", "test"].includes(
        String(process.env.NODE_ENV || "development").toLowerCase()
    );
const getUploadRoot = () =>
    path.resolve(process.cwd(), process.env.UPLOAD_PATH || "./uploads");

const matchesMagic = (buffer, extension) => {
    if (extension === ".jpg" || extension === ".jpeg") {
        return buffer.length >= 3 && buffer.subarray(0, 3).equals(
            Buffer.from([0xff, 0xd8, 0xff])
        );
    }
    if (extension === ".png") {
        return buffer.length >= 8 && buffer.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        );
    }
    if (extension === ".gif") {
        return ["GIF87a", "GIF89a"].some((signature) =>
            buffer.subarray(0, 6).equals(Buffer.from(signature))
        );
    }
    if (extension === ".webp") {
        return buffer.length >= 12 &&
            buffer.toString("ascii", 0, 4) === "RIFF" &&
            buffer.toString("ascii", 8, 12) === "WEBP";
    }
    if (extension === ".webm") {
        return buffer.length >= 4 &&
            buffer.subarray(0, 4).equals(
                Buffer.from([0x1a, 0x45, 0xdf, 0xa3])
            );
    }
    if (extension === ".mp4" || extension === ".mov") {
        if (buffer.length < 12 || buffer.toString("ascii", 4, 8) !== "ftyp") {
            return false;
        }
        const brand = buffer.toString("ascii", 8, 12);
        if (extension === ".mov") {
            return brand === "qt  ";
        }
        return new Set([
            "isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41",
            "mp42", "avc1", "mp71", "M4V ", "3gp4", "3gp5", "3gp6",
            "3g2a",
        ]).has(brand);
    }
    if (extension === ".pdf") {
        return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    }
    return false;
};

const cleanupFiles = async (files) => {
    for (const file of files) {
        const localPath = file.localPath || file.path;
        if (!localPath || localPath.startsWith("/uploads/")) continue;
        try {
            await fs.promises.unlink(localPath);
        } catch (error) {
            if (error.code !== "ENOENT") {
                console.error("Unable to clean rejected CPO/CNO media upload:", error);
            }
        }
    }
};

const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, callback) => {
            const now = new Date();
            const year = String(now.getFullYear());
            const month = String(now.getMonth() + 1).padStart(2, "0");
            const directory = path.join(
                getUploadRoot(),
                "cpo-cno-field-visit",
                year,
                month
            );
            fs.mkdirSync(directory, { recursive: true });
            callback(null, directory);
        },
        filename: (req, file, callback) => {
            const extension = path.extname(file.originalname).toLowerCase();
            callback(null, `${Date.now()}-${crypto.randomUUID()}${extension}`);
        },
    }),
    limits: {
        fileSize: MAX_VIDEO_SIZE,
        files: 20,
        fields: 60,
        parts: 80,
        fieldNameSize: 120,
        fieldSize: 2 * 1024 * 1024,
    },
    fileFilter: (req, file, callback) => {
        if (!/^media_[a-z][a-z0-9_]{0,99}$/.test(file.fieldname)) {
            return callback(
                new Error("Media file fields must use media_<questionKey>")
            );
        }
        const extension = path.extname(file.originalname).toLowerCase();
        const isSignedReport =
            req.allowCpoSignedReport === true &&
            file.fieldname === SIGNED_REPORT_FIELD;
        const expectedMime = isSignedReport
            ? extension === ".pdf"
                ? "application/pdf"
                : null
            : IMAGE_TYPES.get(extension) || VIDEO_TYPES.get(extension);
        if (!expectedMime || expectedMime !== file.mimetype) {
            return callback(
                new Error(
                    isSignedReport
                        ? "Only PDF files are allowed for the signed report"
                        : "Only supported image and video file types are allowed"
                )
            );
        }
        return callback(null, true);
    },
}).any();

module.exports = (req, res, next) => {
    upload(req, res, async (error) => {
        const files = Array.isArray(req.files) ? req.files : [];
        if (error) {
            await cleanupFiles(files);
            return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
                success: false,
                message: error.message || "Media upload failed",
            });
        }

        try {
            for (const file of files) {
                const extension = path.extname(file.originalname).toLowerCase();
                const isImage = IMAGE_TYPES.has(extension);
                const isVideo = VIDEO_TYPES.has(extension);
                const isPdf = extension === ".pdf";
                const maximumSize = isImage
                    ? MAX_IMAGE_SIZE
                    : isPdf
                      ? MAX_PDF_SIZE
                      : MAX_VIDEO_SIZE;
                if (file.size > maximumSize) {
                    await cleanupFiles(files);
                    return res.status(413).json({
                        success: false,
                        message: isImage
                            ? "Image files cannot exceed 10 MB"
                            : isPdf
                              ? "Signed report PDFs cannot exceed 20 MB"
                              : "Video files cannot exceed 50 MB",
                    });
                }

                const handle = await fs.promises.open(file.path, "r");
                const signature = Buffer.alloc(16);
                let bytesRead;
                try {
                    ({ bytesRead } = await handle.read(
                        signature,
                        0,
                        signature.length,
                        0
                    ));
                } finally {
                    await handle.close();
                }
                if (!matchesMagic(signature.subarray(0, bytesRead), extension)) {
                    await cleanupFiles(files);
                    return res.status(400).json({
                        success: false,
                        message: `File content does not match its extension "${extension}"`,
                    });
                }
                file.questionKey = file.fieldname.slice("media_".length);
                file.mediaType = isImage ? "PHOTO" : isVideo ? "VIDEO" : "PDF";
            }

            if (isLocalEnvironment()) {
                for (const file of files) {
                    const relativePath = path.relative(getUploadRoot(), file.path);
                    if (
                        relativePath === ".." ||
                        relativePath.startsWith(`..${path.sep}`) ||
                        path.isAbsolute(relativePath)
                    ) {
                        throw new Error("Invalid local CPO/CNO media path");
                    }
                    file.localPath = file.path;
                    file.path = `/uploads/${relativePath
                        .split(path.sep)
                        .join("/")}`;
                }
                return next();
            }

            for (const file of files) {
                file.localPath = file.path;
                const buffer = await fs.promises.readFile(file.localPath);
                const uploadedPath = await fileServerClient.uploadFile(
                    { ...file, buffer },
                    {
                        location: "cpo-cno-field-visit",
                        keys: yearMonthKeys(),
                    }
                );
                const relativePath = fileServerClient.toUploadsRelative(uploadedPath);
                if (!relativePath) {
                    throw new Error("File server returned an invalid media path");
                }
                file.path = `/uploads/${relativePath}`;
                await fs.promises.unlink(file.localPath);
                file.localPath = undefined;
            }
            return next();
        } catch (validationError) {
            await cleanupFiles(files);
            console.error(
                "Unable to upload CPO/CNO media to the file server:",
                validationError.message
            );
            if (validationError.message === "FILE_SERVER_URL is not configured") {
                return res.status(503).json({
                    success: false,
                    message: "File server is not configured. Set FILE_SERVER_URL in the backend environment.",
                });
            }
            return res.status(502).json({
                success: false,
                message: "Could not store uploaded media on the file server",
            });
        }
    });
};

const yearMonthKeys = () => {
    const now = new Date();
    return [
        String(now.getFullYear()),
        String(now.getMonth() + 1).padStart(2, "0"),
    ];
};

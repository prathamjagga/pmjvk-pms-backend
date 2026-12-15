"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const db = require("../models");
const fileServerClient = require("../utils/fileServerClient");

const SOP_KEY = "PMJVK_CPO_SOP";

const isLocalEnvironment = () =>
    ["local", "development", "test"].includes(
        String(process.env.NODE_ENV || "development").toLowerCase()
    );

const getUploadRoot = () =>
    path.resolve(process.cwd(), process.env.UPLOAD_PATH || "./uploads");

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const getLocalSopFilePath = (storedPath) => {
    const relativePath = fileServerClient.toUploadsRelative(storedPath);
    if (!relativePath || !relativePath.startsWith("cpo-cno-sop/")) {
        throw createError("Stored CPO SOP path is invalid", 500);
    }

    const uploadRoot = getUploadRoot();
    const localPath = path.resolve(uploadRoot, relativePath);
    const relativeToRoot = path.relative(uploadRoot, localPath);
    if (
        !relativeToRoot ||
        relativeToRoot === ".." ||
        relativeToRoot.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativeToRoot)
    ) {
        throw createError("Stored CPO SOP path is invalid", 500);
    }
    return localPath;
};

const getCpoSopDocument = async () => {
    const document = await db.cpoCnoSopDocuments.findByPk(SOP_KEY, {
        attributes: ["filePath", "updatedAt"],
    });
    if (!document) return null;

    const relativePath = fileServerClient.toUploadsRelative(document.filePath);
    if (!relativePath || !relativePath.startsWith("cpo-cno-sop/")) {
        throw createError("Stored CPO SOP path is invalid", 500);
    }
    return {
        filePath: `/uploads/${relativePath}`,
        updatedAt: document.updatedAt,
    };
};

const uploadCpoSop = async (file, userId) => {
    if (!userId) {
        throw createError("Authenticated user ID is missing", 401);
    }
    if (
        !file?.buffer ||
        file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-" ||
        !String(file.originalname || "").toLowerCase().endsWith(".pdf")
    ) {
        throw createError("Uploaded file is not a valid PDF", 400);
    }

    const now = new Date();
    const year = String(now.getFullYear());
    const month = String(now.getMonth() + 1).padStart(2, "0");
    let uploadedPath;
    if (isLocalEnvironment()) {
        const directory = path.join(
            getUploadRoot(),
            "cpo-cno-sop",
            year,
            month
        );
        const filename = `${Date.now()}-${crypto.randomUUID()}.pdf`;
        const localPath = path.join(directory, filename);
        try {
            await fs.promises.mkdir(directory, { recursive: true });
            await fs.promises.writeFile(localPath, file.buffer, { flag: "wx" });
        } catch (error) {
            console.error("Unable to save CPO SOP in local uploads:", error.message);
            throw createError("Could not store the CPO SOP in the local uploads folder", 500);
        }
        uploadedPath = `/uploads/cpo-cno-sop/${year}/${month}/${filename}`;
    } else {
        try {
            uploadedPath = await fileServerClient.uploadFile(file, {
                location: "cpo-cno-sop",
                keys: [year, month],
            });
        } catch (error) {
            if (error.message === "FILE_SERVER_URL is not configured") {
                throw createError(
                    "File server is not configured. Set FILE_SERVER_URL in the backend environment.",
                    503
                );
            }
            console.error("Unable to upload CPO SOP to file server:", error.message);
            throw createError("Could not store the CPO SOP on the file server", 502);
        }
    }

    const relativePath = fileServerClient.toUploadsRelative(uploadedPath);
    if (!relativePath || !relativePath.startsWith("cpo-cno-sop/")) {
        throw createError("File server returned an invalid SOP path", 502);
    }
    const filePath = `/uploads/${relativePath}`;

    await db.cpoCnoSopDocuments.upsert({
        sopKey: SOP_KEY,
        filePath,
        uploadedBy: String(userId),
    });

    const document = await getCpoSopDocument();
    if (!document) {
        throw createError("The uploaded SOP path could not be retrieved", 500);
    }
    return {
        path: document.filePath,
        updatedAt: document.updatedAt,
    };
};

module.exports = {
    getCpoSopDocument,
    getLocalSopFilePath,
    isLocalEnvironment,
    uploadCpoSop,
};

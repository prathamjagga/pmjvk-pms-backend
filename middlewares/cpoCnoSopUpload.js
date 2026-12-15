"use strict";

const path = require("path");
const multer = require("multer");

const MAX_SOP_SIZE = 20 * 1024 * 1024;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_SOP_SIZE,
        files: 1,
        fields: 4,
        parts: 5,
    },
    fileFilter: (req, file, callback) => {
        if (path.extname(file.originalname).toLowerCase() !== ".pdf") {
            return callback(new Error("Only PDF files can be uploaded"));
        }
        return callback(null, true);
    },
}).single("file");

module.exports = (req, res, next) => {
    upload(req, res, (error) => {
        if (error) {
            const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
            return res.status(statusCode).json({
                success: false,
                message:
                    error.code === "LIMIT_FILE_SIZE"
                        ? "The SOP PDF cannot exceed 20 MB"
                        : error.message,
            });
        }
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "PDF file is required in the 'file' field",
            });
        }
        if (
            !req.file.buffer ||
            req.file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
        ) {
            return res.status(400).json({
                success: false,
                message: "Uploaded file is not a valid PDF",
            });
        }
        req.file.mimetype = "application/pdf";
        return next();
    });
};

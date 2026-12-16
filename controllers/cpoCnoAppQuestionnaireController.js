"use strict";

const fs = require("fs");
const path = require("path");
const service = require("../services/cpoCnoAppQuestionnaireService");
const cpoSopService = require("../services/cpoCnoSopService");
const fileServerClient = require("../utils/fileServerClient");
const { APP_QUESTIONS } = require("../utils/cpoCnoAppQuestionnaireDefinition");

const CPO_SOP_FILE_NAME = "PMJVK_CPO_SOP_v01_261215_141330.pdf";
const CPO_SOP_PATH = path.resolve(
    __dirname,
    "../assets/cpo-cno/PMJVK_CPO_SOP_v01_261215_141330.pdf"
);

const getUserId = (req) => req.user?.userId || req.user?.id || req.user?.Id || null;
const APP_QUESTION_KEYS = new Set(
    APP_QUESTIONS.map((question) => question.questionKey)
);
const APP_PHOTO_QUESTION_KEYS = new Set(
    APP_QUESTIONS
        .filter((question) =>
            question.inputType === "PHOTO" ||
            question.inputType === "MULTI_PHOTO"
        )
        .map((question) => question.questionKey)
);
const APP_SINGLE_PHOTO_QUESTION_KEYS = new Set(
    APP_QUESTIONS
        .filter((question) => question.inputType === "PHOTO")
        .map((question) => question.questionKey)
);
const errorResponse = (res, error) => res.status(error.statusCode || 500).json({
    success:false,
    message:error.message,
});
const successResponse = (res, data, message) => res.status(200).json({
    success:true,
    message,
    data,
});

const parseJson = (value, fieldName) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch (error) {
        throw Object.assign(new Error(`${fieldName} must contain valid JSON`), { statusCode:400 });
    }
};

const normalizePhotoAnswer = (questionKey, value) => {
    const isSinglePhoto = APP_SINGLE_PHOTO_QUESTION_KEYS.has(questionKey);
    if (typeof value !== "string") {
        if (isSinglePhoto && Array.isArray(value)) {
            if (value.length === 0) return null;
            if (value.length === 1) return value[0];
        }
        return value;
    }
    const trimmed = value.trim();
    if (!trimmed) return isSinglePhoto ? null : [];
    try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
            if (isSinglePhoto && parsed.length === 0) return null;
            if (isSinglePhoto && parsed.length === 1) return parsed[0];
            return parsed;
        }
        if (parsed === null) return null;
        if (typeof parsed === "string") {
            if (isSinglePhoto) return parsed || null;
            return parsed ? [parsed] : [];
        }
        return parsed;
    } catch {
        return isSinglePhoto ? trimmed : [trimmed];
    }
};

const normalizePhotoAnswers = (answers) => {
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
        return answers;
    }
    const normalizedAnswers = { ...answers };
    for (const [questionKey, answer] of Object.entries(normalizedAnswers)) {
        if (APP_PHOTO_QUESTION_KEYS.has(questionKey)) {
            normalizedAnswers[questionKey] = normalizePhotoAnswer(
                questionKey,
                answer
            );
        }
    }
    return normalizedAnswers;
};

const parseAppAnswers = (body = {}) => {
    const dataField = body.data !== undefined ? "data" : "answers";
    const rawAnswers = body[dataField];
    const parsedAnswers =
        typeof rawAnswers === "string" && rawAnswers.trim() === ""
            ? undefined
            : parseJson(rawAnswers, dataField);
    if (parsedAnswers !== undefined) {
        return normalizePhotoAnswers(parsedAnswers);
    }

    const answers = {};
    for (const [field, value] of Object.entries(body)) {
        const bracketField = field.match(
            /^answers(?:\[([a-z][a-z0-9_]*)\]|\.([a-z][a-z0-9_]*))$/
        );
        const questionKey = bracketField?.[1] || bracketField?.[2] || field;
        if (APP_QUESTION_KEYS.has(questionKey)) {
            answers[questionKey] =
                APP_PHOTO_QUESTION_KEYS.has(questionKey) &&
                typeof value === "string"
                    ? normalizePhotoAnswer(questionKey, value)
                    : value;
        }
    }
    if (Object.keys(answers).length > 0) {
        return normalizePhotoAnswers(answers);
    }
    if (
        typeof body.questionKey === "string" &&
        Object.prototype.hasOwnProperty.call(body, "answer")
    ) {
        return normalizePhotoAnswers({
            [body.questionKey]: body.answer,
        });
    }
    return undefined;
};

const cleanupLocalMedia = async (files) => {
    for (const file of files) {
        if (!file.localPath) continue;
        try {
            await fs.promises.unlink(file.localPath);
        } catch (error) {
            if (error.code !== "ENOENT") {
                console.error("Unable to clean unsaved CPO/CNO media:", error);
            }
        }
    }
};

const getAssignmentQuestionnaire = async (req, res) => {
    try {
        const assignmentId = req.query.id;
        if (!assignmentId) return errorResponse(res, Object.assign(new Error("id query parameter is required"), { statusCode:400 }));
        const result = await service.getAppAssignmentQuestionnaire(getUserId(req), assignmentId, { current:req.query.current || 1 });
        const {
            questions,
            sectionName,
            sectionDescription,
            current,
            nextpage,
            isnextlast,
            hasNextPage,
            isLastPage,
            totalPages,
        } = result;
        return res.status(200).json({
            success:true,
            message:"CPO/CNO app questionnaire fetched successfully",
            inspectionId:result.inspection?.Id || null,
            questions,
            sectionName,
            sectionDescription,
            current,
            nextpage,
            isnextlast,
            hasNextPage,
            isLastPage,
            totalPages,
        });
    } catch (error) {
        return errorResponse(res, error);
    }
};

const saveInspection = async (req, res) => {
    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    try {
        const mediaFiles = uploadedFiles.map((file) => ({
            ...file,
            filePath: file.path,
        }));
        const result = await service.saveAppDraftMedia(
            getUserId(req),
            req.query.id,
            {
                answers:parseAppAnswers(req.body),
                mediaMetadata:parseJson(req.body?.mediaMetadata, "mediaMetadata"),
                removeMedia:parseJson(req.body?.removeMedia, "removeMedia") || [],
                mediaFiles,
            }
        );
        return successResponse(res, result, "CPO/CNO app questionnaire draft saved successfully");
    } catch (error) {
        await cleanupLocalMedia(uploadedFiles);
        return errorResponse(res, error);
    }
};

const submitInspection = async (req, res) => {
    try {
        const inspectionId = req.query.id;
        if (!inspectionId) return errorResponse(res, Object.assign(new Error("id query parameter is required"), { statusCode:400 }));
        const result = await service.submitAppInspection(getUserId(req), inspectionId);
        return successResponse(res, result, "CPO/CNO app questionnaire submitted successfully");
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getCpoSopPath = async (req, res) => {
    try {
        const document = await cpoSopService.getCpoSopDocument();
        if (!document) {
            return errorResponse(
                res,
                Object.assign(new Error("CPO SOP file path has not been uploaded"), {
                    statusCode: 404,
                })
            );
        }
        return successResponse(
            res,
            {
                path: document.filePath,
                updatedAt: document.updatedAt,
            },
            "CPO SOP file path fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const uploadCpoSop = async (req, res) => {
    try {
        const document = await cpoSopService.uploadCpoSop(
            req.file,
            getUserId(req)
        );
        return successResponse(
            res,
            document,
            "CPO SOP uploaded successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const serveCpoSopFile = (res, filePath, disposition, label) =>
    res.sendFile(
        filePath,
        {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `${disposition}; filename="${CPO_SOP_FILE_NAME}"`,
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        },
        (error) => {
            if (!error) return;
            console.error(`Unable to serve ${label}:`, error.message);
            if (!res.headersSent) {
                errorResponse(
                    res,
                    Object.assign(new Error("Unable to serve the CPO SOP PDF"), {
                        statusCode: error.status === 404 ? 404 : 500,
                    })
                );
            }
        }
    );

const serveBundledCpoSop = (res, disposition) =>
    serveCpoSopFile(res, CPO_SOP_PATH, disposition, "bundled CPO SOP PDF");

const serveCpoSop = async (res, disposition) => {
    try {
        const document = await cpoSopService.getCpoSopDocument();
        if (!document) {
            return serveBundledCpoSop(res, disposition);
        }

        if (cpoSopService.isLocalEnvironment()) {
            return serveCpoSopFile(
                res,
                cpoSopService.getLocalSopFilePath(document.filePath),
                disposition,
                "local CPO SOP PDF"
            );
        }

        const relativePath = fileServerClient.toUploadsRelative(document.filePath);
        if (!relativePath) {
            throw Object.assign(new Error("Stored CPO SOP path is invalid"), {
                statusCode: 500,
            });
        }
        const remoteFile = await fileServerClient.getFileStream(relativePath);
        if (!remoteFile) {
            throw Object.assign(new Error("CPO SOP file was not found on the file server"), {
                statusCode: 404,
            });
        }

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `${disposition}; filename="${CPO_SOP_FILE_NAME}"`
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (remoteFile.contentLength) {
            res.setHeader("Content-Length", remoteFile.contentLength);
        }
        remoteFile.stream.on("error", (error) => {
            console.error("Unable to stream CPO SOP PDF:", error.message);
            if (res.headersSent) {
                res.destroy(error);
            } else {
                res.removeHeader("Content-Length");
                res.removeHeader("Content-Disposition");
                errorResponse(
                    res,
                    Object.assign(new Error("Unable to serve the CPO SOP PDF"), {
                        statusCode: 502,
                    })
                );
            }
        });
        return remoteFile.stream.pipe(res);
    } catch (error) {
        return errorResponse(res, error);
    }
};

const viewCpoSop = (req, res) => serveCpoSop(res, "inline");
const downloadCpoSop = (req, res) => serveCpoSop(res, "attachment");

module.exports = {
    downloadCpoSop,
    getCpoSopPath,
    getAssignmentQuestionnaire,
    parseAppAnswers,
    saveInspection,
    submitInspection,
    uploadCpoSop,
    viewCpoSop,
};
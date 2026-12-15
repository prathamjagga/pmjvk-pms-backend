"use strict";

const fs = require("fs");
const service = require("../services/cpoCnoAppQuestionnaireService");
const { APP_QUESTIONS } = require("../utils/cpoCnoAppQuestionnaireDefinition");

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

const parseAppAnswers = (body = {}) => {
    const dataField = body.data !== undefined ? "data" : "answers";
    const rawAnswers = body[dataField];
    const parsedAnswers =
        typeof rawAnswers === "string" && rawAnswers.trim() === ""
            ? undefined
            : parseJson(rawAnswers, dataField);
    if (parsedAnswers !== undefined) return parsedAnswers;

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
                    ? parseJson(value, `answers[${questionKey}]`)
                    : value;
        }
    }
    if (Object.keys(answers).length > 0) return answers;
    if (
        typeof body.questionKey === "string" &&
        Object.prototype.hasOwnProperty.call(body, "answer")
    ) {
        return { [body.questionKey]: body.answer };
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
            questions,
            sectionName,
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

module.exports = {
    getAssignmentQuestionnaire,
    parseAppAnswers,
    saveInspection,
    submitInspection,
};
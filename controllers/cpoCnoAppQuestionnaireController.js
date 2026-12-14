"use strict";

const fs = require("fs");
const path = require("path");
const service = require("../services/cpoCnoAppQuestionnaireService");

const getUserId = (req) => req.user?.userId || req.user?.id || req.user?.Id || null;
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
        const mediaFiles = uploadedFiles.map((file) => {
            const relativePath = path.relative(path.resolve(__dirname, "../uploads"), file.path).split(path.sep).join("/");
            return { ...file, filePath:`/uploads/${relativePath}` };
        });
        const result = await service.saveAppDraftMedia(
            getUserId(req),
            req.query.id,
            {
                answers:parseJson(req.body?.answers, "answers"),
                mediaMetadata:parseJson(req.body?.mediaMetadata, "mediaMetadata"),
                removeMedia:parseJson(req.body?.removeMedia, "removeMedia") || [],
                mediaFiles,
            }
        );
        return successResponse(res, result, "CPO/CNO app questionnaire draft saved successfully");
    } catch (error) {
        for (const file of uploadedFiles) {
            try { await fs.promises.unlink(file.path); } catch (_) {}
        }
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

module.exports = { getAssignmentQuestionnaire, saveInspection, submitInspection };
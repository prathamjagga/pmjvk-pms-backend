"use strict";

const fs = require("fs");
const path = require("path");
const service = require("../services/cpoCnoFieldVisitService");
const { successResponse, errorResponse } = require("../utils/cpoCnoResponse");

const getUserId = (req) =>
    req.user?.userId || req.user?.id || req.user?.Id || null;

const getAssignmentId = (req) =>
    req.query.id || req.params.assignmentId;

const getInspectionId = (req) =>
    req.query.id || req.query.inspectionId || req.body?.inspectionId;

const respond = (res, operation, message, statusCode = 200) =>
    operation
        .then((data) => successResponse(res, data, message, statusCode))
        .catch((error) => errorResponse(res, error));

const listQuestions = (req, res) =>
    respond(
        res,
        service.getQuestionSet({
            includeInactive:
                String(req.query.includeInactive).toLowerCase() === "true",
        }),
        "CPO/CNO questionnaire questions fetched successfully"
    );

const createQuestion = (req, res) =>
    respond(
        res,
        service.createQuestion(req.body, getUserId(req)),
        "Question created successfully",
        201
    );

const updateQuestion = (req, res) =>
    respond(
        res,
        service.updateQuestion(
            req.query.id || req.params.questionId,
            req.body,
            getUserId(req)
        ),
        "Question updated successfully"
    );

const deleteQuestion = (req, res) =>
    respond(
        res,
        service.deleteQuestion(
            req.query.id || req.params.questionId,
            getUserId(req)
        ),
        "Question deactivated successfully"
    );

const listProjects = (req, res) =>
    respond(
        res,
        service.listProjects(req.query),
        "Projects fetched successfully"
    );

const listOfficers = (req, res) =>
    respond(
        res,
        service.listOfficers(req.query),
        "CPO/CNO users fetched successfully"
    );

const listCpoDashboardUsers = (req, res) =>
    respond(
        res,
        service.listCpoDashboardUsers(req.query),
        "CPO users dashboard data fetched successfully"
    );

const allocateProject = (req, res) =>
    respond(
        res,
        service.allocateProject({
            userId: req.body?.userId,
            projectIdentifier: req.body?.projectId,
            assignedBy: getUserId(req),
            remarks: req.body?.remarks,
        }),
        "Project assigned successfully",
        201
    );

const listAssignments = (req, res) =>
    respond(
        res,
        service.listAssignments(req.query),
        "Project assignments fetched successfully"
    );

const deallocateProject = (req, res) =>
    respond(
        res,
        service.deallocateProject(
            req.query.id || req.params.assignmentId
        ),
        "Project assignment deactivated successfully"
    );

const listInspections = (req, res) =>
    respond(
        res,
        service.listInspections(req.query),
        "CPO/CNO inspections fetched successfully"
    );

const getAdminInspection = (req, res) =>
    respond(
        res,
        service.getAdminInspection(req.params.inspectionId),
        "CPO/CNO inspection fetched successfully"
    );

const getMyProjects = (req, res) =>
    service
        .getMyProjects(getUserId(req), req.query)
        .then(({ projects, ...summary }) =>
            res.status(200).json({
                success: true,
                message: "Assigned projects fetched successfully",
                data: projects,
                ...summary,
            })
        )
        .catch((error) => errorResponse(res, error));

const getCpoDashboard = (req, res) =>
    respond(
        res,
        service.getCpoDashboard(getUserId(req)),
        "CPO/CNO dashboard fetched successfully"
    );

const getAssignmentQuestionnaire = (req, res) => {
    const assignmentId = req.query.id || req.params.assignmentId;
    if (!assignmentId) {
        return errorResponse(
            res,
            Object.assign(new Error("id query parameter is required"), {
                statusCode: 400,
            })
        );
    }
    return service
        .getAssignmentQuestionnaire(
            getUserId(req),
            assignmentId,
            { current: req.query.current || 1 }
        )
        .then(({ questions, ...metadata }) =>
            res.status(200).json({
                success: true,
                message: "Project questionnaire fetched successfully",
                inspectionId: metadata.inspectionId || metadata.inspection?.Id || null,
                ...metadata,
                data: questions,
            })
        )
        .catch((error) => errorResponse(res, error));
};

const removeUploadedFile = async (filePath) => {
    if (!filePath) return;
    try {
        await fs.promises.unlink(filePath);
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("Unable to remove rejected CPO/CNO upload:", error);
        }
    }
};

const getStoredUploadPath = (filePath) => {
    const uploadsRoot = path.resolve(__dirname, "../uploads");
    if (typeof filePath !== "string" || !filePath.startsWith("/uploads/")) {
        throw Object.assign(new Error("Invalid stored media path"), {
            statusCode: 500,
        });
    }
    const relativePath = filePath
        .slice("/uploads/".length)
        .split("/")
        .join(path.sep);
    const storedPath = path.resolve(uploadsRoot, relativePath);
    if (!storedPath.startsWith(`${uploadsRoot}${path.sep}`)) {
        throw Object.assign(new Error("Invalid stored media path"), {
            statusCode: 500,
        });
    }
    return storedPath;
};

const removeStoredUpload = async (filePath) => {
    const storedPath = getStoredUploadPath(filePath);
    try {
        await fs.promises.unlink(storedPath);
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw Object.assign(
                new Error("Draft saved but replaced media file could not be removed"),
                { statusCode: 500, cause: error }
            );
        }
    }
};

const parseJsonField = (value, fieldName) => {
    if (value === undefined) return undefined;
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch (error) {
        throw Object.assign(
            new Error(`${fieldName} must contain valid JSON`),
            { statusCode: 400 }
        );
    }
};

const createInspection = async (req, res) => {
    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    let result;
    try {
        const mediaFiles = uploadedFiles.map((file) => {
            if (
                typeof file.path === "string" &&
                file.path.startsWith("/uploads/")
            ) {
                return {
                    ...file,
                    filePath: file.path,
                };
            }
            const relativePath = path
                .relative(path.resolve(__dirname, "../uploads"), file.path)
                .split(path.sep)
                .join("/");
            if (relativePath.startsWith("..")) {
                throw Object.assign(new Error("Invalid uploaded file location"), {
                    statusCode: 400,
                });
            }
            return {
                ...file,
                filePath: `/uploads/${relativePath}`,
            };
        });
        result = await service.saveDraft(
            getUserId(req),
            getAssignmentId(req),
            {
                answers: parseJsonField(req.body?.answers, "answers"),
                mediaMetadata: parseJsonField(
                    req.body?.mediaMetadata,
                    "mediaMetadata"
                ) || {},
                removeMedia:
                    parseJsonField(req.body?.removeMedia, "removeMedia") || [],
                mediaFiles,
            }
        );
    } catch (error) {
        for (const file of uploadedFiles) {
            await removeUploadedFile(file.localPath || file.path);
        }
        return errorResponse(res, error);
    }
    try {
        for (const filePath of result.replacedFilePaths) {
            await removeStoredUpload(filePath);
        }
    } catch (error) {
        return errorResponse(res, error);
    }
    return successResponse(
        res,
        result.inspection,
        "Inspection draft saved successfully"
    );
};

const saveStaticInspectionDraft = (req, res) =>
    respond(
        res,
        service.saveStaticInspectionDraft(getUserId(req), req.body),
        "Questionnaire draft saved successfully"
    );

const submitInspection = (req, res) => {
    const inspectionId = getInspectionId(req);
    if (inspectionId) {
        return respond(
            res,
            service.submitInspection(getUserId(req), inspectionId),
            "Questionnaire submitted successfully"
        );
    }
    if (req.query.assignmentId) {
        return respond(
            res,
            service.submitInspectionByAssignment(
                getUserId(req),
                req.query.assignmentId
            ),
            "Questionnaire submitted successfully"
        );
    }
    if (req.body?.assignmentId) {
        return respond(
            res,
            service.submitStaticInspection(getUserId(req), req.body),
            "Questionnaire submitted successfully"
        );
    }
    return errorResponse(
        res,
        Object.assign(new Error("Inspection id or assignmentId is required"), {
            statusCode: 400,
        })
    );
};

module.exports = {
    allocateProject,
    createInspection,
    createQuestion,
    deallocateProject,
    deleteQuestion,
    getAdminInspection,
    getAssignmentQuestionnaire,
    getCpoDashboard,
    getMyProjects,
    listCpoDashboardUsers,
    listAssignments,
    listInspections,
    listOfficers,
    listProjects,
    listQuestions,
    saveStaticInspectionDraft,
    submitInspection,
    updateQuestion,
};

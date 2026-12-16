"use strict";

const express = require("express");
const authMiddleware = require("../middlewares/authMiddleware");
const requirePermission = require("../middlewares/cpoCnoPermissionMiddleware");
const uploadFieldVisitMedia = require("../middlewares/cpoCnoFieldVisitMediaUpload");
const requireAdminRole = require("../middlewares/requireAdminRole");
const uploadCpoSopPdf = require("../middlewares/cpoCnoSopUpload");
const controller = require("../controllers/cpoCnoFieldVisitController");
const appQuestionnaireController = require("../controllers/cpoCnoAppQuestionnaireController");
const service = require("../services/cpoCnoFieldVisitService");
const { errorResponse } = require("../utils/cpoCnoResponse");

const router = express.Router();
router.get("/admin/cpo-users", controller.listCpoDashboardUsers);
router.use(authMiddleware);
router.post(
    "/admin/sop",
    requireAdminRole,
    uploadCpoSopPdf,
    appQuestionnaireController.uploadCpoSop
);
router.get("/sop/path", appQuestionnaireController.getCpoSopPath);

const requireOfficer = async (req, res, next) => {
    try {
        await service.requireOfficer(
            req.user?.userId || req.user?.id || req.user?.Id
        );
        return next();
    } catch (error) {
        return errorResponse(res, error);
    }
};

const requireMyProjectsAccess = async (req, res, next) => {
    try {
        await service.requireMyProjectsAccess(
            req.user?.userId || req.user?.id || req.user?.Id
        );
        return next();
    } catch (error) {
        return errorResponse(res, error);
    }
};

const allowSignedReportUpload = (req, res, next) => {
    req.allowCpoSignedReport = true;
    return next();
};

const requireRequestIds = (...parameterNames) => (req, res, next) => {
    const hasRequiredIds = parameterNames.every((parameterName) =>
        parameterName === "id"
            ? Boolean(req.query.id || req.params.inspectionId || req.params.assignmentId)
            : Boolean(req.query[parameterName] || req.params[parameterName])
    );
    if (!hasRequiredIds) {
        return res.status(400).json({
            success: false,
            message: "Required id query parameter is missing",
        });
    }
    return next();
};

const requireInspectionSubmissionTarget = (req, res, next) => {
    if (
        req.query.id ||
        req.query.inspectionId ||
        req.query.assignmentId ||
        req.params.inspectionId ||
        (typeof req.body?.inspectionId === "string" &&
            req.body.inspectionId.trim()) ||
        (typeof req.body?.assignmentId === "string" &&
            req.body.assignmentId.trim())
    ) {
        return next();
    }
    return res.status(400).json({
        success: false,
        message: "Inspection id or assignmentId is required",
    });
};

const manageQuestions = requirePermission("CPO_CNO_QUESTION_MANAGE");
const manageAssignments = requirePermission("CPO_CNO_PROJECT_ASSIGN");
const viewInspections = requirePermission("CPO_CNO_INSPECTION_VIEW");

router.get("/admin/questions", manageQuestions, controller.listQuestions);
router.post("/admin/questions", manageQuestions, controller.createQuestion);
router.post(
    "/admin/questions/update",
    manageQuestions,
    requireRequestIds("id"),
    controller.updateQuestion
);
router.post(
    "/admin/questions/deactivate",
    manageQuestions,
    requireRequestIds("id"),
    controller.deleteQuestion
);

router.get("/admin/projects", manageAssignments, controller.listProjects);
router.get("/admin/officers", manageAssignments, controller.listOfficers);
router.get(
    "/admin/assignments",
    manageAssignments,
    controller.listAssignments
);
router.post(
    "/admin/assignments",
    manageAssignments,
    controller.allocateProject
);
router.post(
    "/admin/assignments/deallocate",
    manageAssignments,
    requireRequestIds("id"),
    controller.deallocateProject
);

router.get(
    "/admin/inspections",
    viewInspections,
    controller.listInspections
);
router.get(
    "/admin/inspections/:inspectionId",
    viewInspections,
    controller.getAdminInspection
);

router.get(
    "/my-projects",
    requireMyProjectsAccess,
    controller.getMyProjects
);
router.get("/dashboard", requireOfficer, controller.getCpoDashboard);
router.get(
    "/assignments/questionnaire",
    requireOfficer,
    controller.getAssignmentQuestionnaire
);
router.post(
    "/assignments/inspections",
    requireOfficer,
    requireRequestIds("id"),
    allowSignedReportUpload,
    uploadFieldVisitMedia,
    controller.createInspection
);
router.post(
    "/inspections/submit",
    requireOfficer,
    requireInspectionSubmissionTarget,
    controller.submitInspection
);
router.post("/inspections/save", requireOfficer, controller.saveStaticInspectionDraft);

module.exports = router;

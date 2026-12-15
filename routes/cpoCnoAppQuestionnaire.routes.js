"use strict";

const express = require("express");
const authMiddleware = require("../middlewares/authMiddleware");
const uploadMedia = require("../middlewares/cpoCnoFieldVisitMediaUpload");
const requireAdminRole = require("../middlewares/requireAdminRole");
const uploadCpoSopPdf = require("../middlewares/cpoCnoSopUpload");
const controller = require("../controllers/cpoCnoAppQuestionnaireController");
const service = require("../services/cpoCnoAppQuestionnaireService");
const { errorResponse } = require("../utils/cpoCnoResponse");

const router = express.Router();
router.use(authMiddleware);

const requireOfficer = async (req, res, next) => {
    try {
        await service.requireOfficer(req.user?.userId || req.user?.id || req.user?.Id);
        return next();
    } catch (error) {
        return errorResponse(res, error);
    }
};

router.get("/assignments/questionnaire", requireOfficer, controller.getAssignmentQuestionnaire);
router.post("/assignments/inspections", requireOfficer, uploadMedia, controller.saveInspection);
router.post("/inspections/submit", requireOfficer, controller.submitInspection);
router.post(
    "/admin/sop",
    requireAdminRole,
    uploadCpoSopPdf,
    controller.uploadCpoSop
);
router.get("/sop/path", controller.getCpoSopPath);
router.get("/sop/view", controller.viewCpoSop);
router.get("/sop/download", controller.downloadCpoSop);

module.exports = router;
"use strict";

const express = require("express");

const router = express.Router();

const authMiddleware = require("../middlewares/authMiddleware");
const tpqcTestUser = require("../middlewares/tpqcTestUser");
const requireTpqcPermission = require("../middlewares/tpqcPermissionMiddleware");

const adminQuestionnaireController = require(
  "../controllers/tpqc/adminQuestionnaireController"
);

const questionnaireController = require(
  "../controllers/tpqc/questionnaireController"
);

const masterDataController = require(
  "../controllers/tpqc/masterDataController"
);

const assessmentController = require(
  "../controllers/tpqc/assessmentController"
);
const dashboardController = require(
  "../controllers/tpqc/dashboardController"
);
const { getTpqcAnswerUpload } = require("../middlewares/uploadFiles");

const TPQC_ADMIN_READ_PERMISSIONS = [
  "TPQC_QUESTIONNAIRE_CREATE",
  "TPQC_QUESTIONNAIRE_PUBLISH",
  "TPQC_QUESTIONNAIRE_DEACTIVATE",
  "TPQC_QUESTIONNAIRE_MANAGE",
];


// ==========================================================================
// Authentication
// ==========================================================================

const useTpqcTestAuth =
  process.env.TPQC_NO_AUTH === "true" &&
  new Set(["local", "development", "dev", "qa", "staging"])
    .has((process.env.NODE_ENV || "development").toLowerCase());

router.use(useTpqcTestAuth ? tpqcTestUser : authMiddleware);


/*
|--------------------------------------------------------------------------
| Authentication
|--------------------------------------------------------------------------
|
| Later replace temporary test authentication with actual NIGRANI
| authentication middleware.
|
*/

// Cascading questionnaire master data
router.get(
  "/master/sectors",
  masterDataController.getSectors
);

router.get(
  "/master/sectors/:sectorId/project-types",
  masterDataController.getProjectTypesBySector
);

router.get(
  "/master/project-types/:projectTypeId/archetypes",
  masterDataController.getArchetypesByProjectType
);

// const authMiddleware = require("../middlewares/authMiddleware");
// router.use(authMiddleware);


// ==========================================================================
// ADMIN - QUESTIONNAIRE
// ==========================================================================

router.get(
  "/dashboard",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  dashboardController.getDashboard
);

router.post(
  "/questionnaires",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_CREATE"),
  questionnaireController.createQuestionnaire
);

router.get(
  "/questionnaires",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  questionnaireController.getQuestionnaires
);

router.get(
  "/questionnaires/applicable-roles",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  questionnaireController.getApplicableRoles
);

router.get(
  "/questionnaires/:id",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  questionnaireController.getQuestionnaire
);

router.post(
  "/questionnaires/:id/publish",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_PUBLISH"),
  questionnaireController.publishQuestionnaire
);

router.post(
  "/questionnaires/:id/deactivate",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_DEACTIVATE"),
  questionnaireController.deactivateQuestionnaire
);

router.post(
  "/questionnaires/:id/activate",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_DEACTIVATE"),
  questionnaireController.activateQuestionnaire
);


// ==========================================================================
// ADMIN - QUESTIONNAIRE BUILDER
// ==========================================================================

// Update questionnaire
router.put(
  "/questionnaires/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.updateQuestionnaire
);


// Delete / deactivate questionnaire
router.delete(
  "/questionnaires/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.deleteQuestionnaire
);


// Clone questionnaire / create new version
router.post(
  "/questionnaires/:id/clone",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_CREATE"),
  adminQuestionnaireController.cloneQuestionnaire
);


// ==========================================================================
// HEADINGS
// ==========================================================================

// Add heading
router.post(
  "/questionnaires/:questionnaireId/headings",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.addHeading
);


// Edit heading
router.put(
  "/headings/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.updateHeading
);


// Delete heading
router.delete(
  "/headings/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.deleteHeading
);


// Reorder headings
router.put(
  "/questionnaires/:questionnaireId/headings/reorder",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.reorderHeadings
);


// ==========================================================================
// QUESTIONS
// ==========================================================================

// Fetch all questions, including deactivated questions, for admin management
router.get(
  "/questionnaires/:questionnaireId/questions",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  adminQuestionnaireController.getQuestionnaireQuestions
);

// Update multiple questions belonging to one questionnaire atomically
router.post(
  "/questionnaires/:questionnaireId/questions/bulk",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.bulkUpdateQuestions
);

// Add question
router.post(
  "/headings/:headingId/questions",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.addQuestion
);


// Edit question (POST supported for clients that use POST for updates)
router.post(
  "/questions/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.updateQuestion
);

// Keep PUT available for existing clients
router.put(
  "/questions/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.updateQuestion
);

// Activate / deactivate a question
router.post(
  "/questions/:id/activate",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.activateQuestion
);

router.post(
  "/questions/:id/deactivate",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.deactivateQuestion
);


// Delete question
router.delete(
  "/questions/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.deleteQuestion
);


// Reorder questions
router.put(
  "/headings/:headingId/questions/reorder",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.reorderQuestions
);


// ==========================================================================
// DROPDOWN OPTIONS
// ==========================================================================

// Add option
router.post(
  "/questions/:questionId/options",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.addOption
);


// Edit option
router.put(
  "/options/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.updateOption
);


// Delete option
router.delete(
  "/options/:id",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.deleteOption
);


// Reorder options
router.put(
  "/questions/:questionId/options/reorder",
  requireTpqcPermission("TPQC_QUESTIONNAIRE_MANAGE"),
  adminQuestionnaireController.reorderOptions
);


// ==========================================================================
// USER - PROJECTS
// ==========================================================================

// Get projects allocated to logged-in user
//
//
// Sector
// Archetype
// PQ Project Type
//
// Then loads matching published questionnaire.

router.get(
  "/my-projects",
  assessmentController.getMyProjects
);

router.get(
  "/projects/:projectId/questionnaire",
  assessmentController.getProjectQuestionnaire
);

router.get(
  "/units/:unitId/questionnaire",
  assessmentController.getProjectQuestionnaire
);

router.get(
  "/projects/:projectId/questions",
  assessmentController.getProjectQuestionsByProjectId
);

router.get(
  "/units/:unitId/questions",
  assessmentController.getProjectQuestionsByProjectId
);

router.get(
  "/units/:unitId/responses",
  requireTpqcPermission(TPQC_ADMIN_READ_PERMISSIONS),
  assessmentController.getUnitAssessmentResponses
);


// ==========================================================================
// ASSESSMENT
// ==========================================================================

// Create assessment draft
router.post(
  "/assessments",
  assessmentController.createAssessment
);


// Developer-compatible questionnaire save adapter
router.post(
  "/questionnaire",
  assessmentController.saveDeveloperQuestionnaire
);

// Submit answers directly after fetching project questions.
router.post(
  "/projects/:projectId/submit",
  getTpqcAnswerUpload(),
  (req, res, next) => {
    req.body = {
      ...req.body,
      projectId: req.params.projectId,
    };
    next();
  },
  assessmentController.submitProjectAnswers
);

router.post(
  "/units/:unitId/submit",
  getTpqcAnswerUpload(),
  (req, res, next) => {
    req.body = {
      ...req.body,
      unitId: req.params.unitId,
    };
    next();
  },
  assessmentController.submitProjectAnswers
);


// Get logged-in user's assessments
router.get(
  "/assessments",
  assessmentController.getMyAssessments
);


router.get(
  "/assessments/:id",
  assessmentController.getAssessment
);


// Save assessment responses
router.put(
  "/assessments/:id/responses",
  getTpqcAnswerUpload(),
  assessmentController.saveResponses
);


// Submit assessment
router.post(
  "/assessments/:id/submit",
  assessmentController.submitAssessment
);


router.get(
  "/questions",
  assessmentController.getProjectQuestions
);

// ==========================================================================

module.exports = router;
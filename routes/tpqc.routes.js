"use strict";

const express = require("express");

const router = express.Router();

const authMiddleware = require("../middlewares/authMiddleware");
const tpqcTestUser = require("../middlewares/tpqcTestUser");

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
const { getTpqcAnswerUpload } = require("../middlewares/uploadFiles");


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

router.post(
  "/questionnaires",
  questionnaireController.createQuestionnaire
);

router.get(
  "/questionnaires",
  questionnaireController.getQuestionnaires
);

router.get(
  "/questionnaires/:id",
  questionnaireController.getQuestionnaire
);

router.post(
  "/questionnaires/:id/publish",
  questionnaireController.publishQuestionnaire
);

router.post(
  "/questionnaires/:id/deactivate",
  questionnaireController.deactivateQuestionnaire
);

router.post(
  "/questionnaires/:id/activate",
  questionnaireController.activateQuestionnaire
);


// ==========================================================================
// ADMIN - QUESTIONNAIRE BUILDER
// ==========================================================================

// Update questionnaire
router.put(
  "/questionnaires/:id",
  adminQuestionnaireController.updateQuestionnaire
);


// Delete / deactivate questionnaire
router.delete(
  "/questionnaires/:id",
  adminQuestionnaireController.deleteQuestionnaire
);


// Clone questionnaire / create new version
router.post(
  "/questionnaires/:id/clone",
  adminQuestionnaireController.cloneQuestionnaire
);


// ==========================================================================
// HEADINGS
// ==========================================================================

// Add heading
router.post(
  "/questionnaires/:questionnaireId/headings",
  adminQuestionnaireController.addHeading
);


// Edit heading
router.put(
  "/headings/:id",
  adminQuestionnaireController.updateHeading
);


// Delete heading
router.delete(
  "/headings/:id",
  adminQuestionnaireController.deleteHeading
);


// Reorder headings
router.put(
  "/questionnaires/:questionnaireId/headings/reorder",
  adminQuestionnaireController.reorderHeadings
);


// ==========================================================================
// QUESTIONS
// ==========================================================================

// Fetch all questions, including deactivated questions, for admin management
router.get(
  "/questionnaires/:questionnaireId/questions",
  adminQuestionnaireController.getQuestionnaireQuestions
);

// Update multiple questions belonging to one questionnaire atomically
router.post(
  "/questionnaires/:questionnaireId/questions/bulk",
  adminQuestionnaireController.bulkUpdateQuestions
);

// Add question
router.post(
  "/headings/:headingId/questions",
  adminQuestionnaireController.addQuestion
);


// Edit question (POST supported for clients that use POST for updates)
router.post(
  "/questions/:id",
  adminQuestionnaireController.updateQuestion
);

// Keep PUT available for existing clients
router.put(
  "/questions/:id",
  adminQuestionnaireController.updateQuestion
);

// Activate / deactivate a question
router.post(
  "/questions/:id/activate",
  adminQuestionnaireController.activateQuestion
);

router.post(
  "/questions/:id/deactivate",
  adminQuestionnaireController.deactivateQuestion
);


// Delete question
router.delete(
  "/questions/:id",
  adminQuestionnaireController.deleteQuestion
);


// Reorder questions
router.put(
  "/headings/:headingId/questions/reorder",
  adminQuestionnaireController.reorderQuestions
);


// ==========================================================================
// DROPDOWN OPTIONS
// ==========================================================================

// Add option
router.post(
  "/questions/:questionId/options",
  adminQuestionnaireController.addOption
);


// Edit option
router.put(
  "/options/:id",
  adminQuestionnaireController.updateOption
);


// Delete option
router.delete(
  "/options/:id",
  adminQuestionnaireController.deleteOption
);


// Reorder options
router.put(
  "/questions/:questionId/options/reorder",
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
  "/projects/:projectId/questions",
  assessmentController.getProjectQuestionsByProjectId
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
"use strict";

const express = require("express");
const authMiddleware = require("../middlewares/authMiddleware");
const qprController = require("../controllers/qprController");

const router = express.Router();

router.use(authMiddleware);

router.get("/projects", qprController.listProjects);
router.post(
  "/projects/:projectId/progress",
  qprController.updateNonInfraProgress
);
router.get("/units", qprController.listUnits);
router.post(
  "/units/physical-status/bulk",
  qprController.updatePhysicalStatuses
);
router.get("/units/:unitId/history", qprController.getUnitHistory);
router.post(
  "/units/:unitId/physical-status",
  qprController.updatePhysicalStatus
);

module.exports = router;

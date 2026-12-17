"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const nirdprController = require("../controllers/nirdprController");

routes.get(
  "/stats",
  authMiddleware,
  nirdprController.getStats
);

routes.get(
  "/summary",
  authMiddleware,
  nirdprController.getSummary
);

routes.get(
  "/units",
  authMiddleware,
  nirdprController.listUnits
);

routes.get(
  "/units/assigned",
  authMiddleware,
  nirdprController.listAssignedUnits
);

routes.get(
  "/assignees",
  authMiddleware,
  nirdprController.listAssignees
);

routes.get(
  "/assignments",
  authMiddleware,
  nirdprController.listAssignments
);

routes.put(
  "/assignments",
  authMiddleware,
  nirdprController.saveAssignments
);

routes.delete(
  "/assignments",
  authMiddleware,
  nirdprController.removeAssignments
);

routes.get(
  "/units/:Id",
  authMiddleware,
  nirdprController.getUnit
);

routes.get(
  "/response",
  authMiddleware,
  nirdprController.getResponse
);

routes.put(
  "/response",
  authMiddleware,
  nirdprController.updateResponse
);

// Partial update of an NIRDPR response. Implemented as POST, not PATCH,
// because the deployment environment blocks the PATCH method.
routes.post(
  "/response",
  authMiddleware,
  nirdprController.patchResponse
);

module.exports = routes;

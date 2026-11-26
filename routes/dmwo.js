"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const dmwoController = require("../controllers/dmwoController");

routes.get("/units", authMiddleware, dmwoController.listUnits);

routes.get("/response", authMiddleware, dmwoController.getResponse);

// Partial save. POST rather than PATCH because the deployment environment
// blocks PATCH. Creates the row for unitId when one does not exist yet.
routes.post("/response", authMiddleware, dmwoController.saveResponse);

module.exports = routes;

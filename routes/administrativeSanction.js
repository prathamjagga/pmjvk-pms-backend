const administrativeSanctionController = require("../controllers/administrativeSanctionController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

routes.post("/submit", authMiddleware, checkPermission("proposals", "approve_reject_proposal"), administrativeSanctionController.submit);

module.exports = routes;

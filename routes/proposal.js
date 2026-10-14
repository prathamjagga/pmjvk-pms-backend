const proposalController = require("../controllers/proposalController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

routes.get(
  "/list",
  authMiddleware,
  checkPermission("proposals", "view_proposal"),
  proposalController.list
);

routes.get(
  "/statuses",
  authMiddleware,
  checkPermission("proposals", "view_proposal"),
  proposalController.getStatuses
);

module.exports = routes;

const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const routes = require("express").Router();

routes.get("/dashboard", authMiddleware, checkPermission("dashboard", "view_dashboard"), dashboardController.getDashboard);
routes.get(
  "/financial-summary",
  dashboardController.getFinancialSummary
);
routes.get(
  "/project-type-state-summary",
  authMiddleware,
  checkPermission("dashboard", "view_dashboard"),
  dashboardController.getProjectTypeStateSummary
);
routes.get("/homepage-data", authMiddleware, checkPermission("dashboard", "view_dashboard"), dashboardController.getHomepageData);

module.exports = routes;

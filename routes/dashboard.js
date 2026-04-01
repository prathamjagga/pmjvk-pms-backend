const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const routes = require("express").Router();

routes.use(authMiddleware);

routes.get("/dashboard", checkPermission("dashboard", "view_dashboard"), dashboardController.getDashboard);
routes.get(
  "/financial-summary",
  checkPermission("dashboard", "view_dashboard"),
  dashboardController.getFinancialSummary
);
routes.get(
  "/project-type-state-summary",
  checkPermission("dashboard", "view_dashboard"),
  dashboardController.getProjectTypeStateSummary
);
routes.get("/homepage-data", checkPermission("dashboard", "view_dashboard"), dashboardController.getHomepageData);

module.exports = routes;

const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

routes.get("/dashboard",authMiddleware,  dashboardController.getDashboard);
routes.get(
  "/financial-summary",
  dashboardController.getFinancialSummary
);
routes.get(
  "/project-type-state-summary",
  dashboardController.getProjectTypeStateSummary
);
routes.get("/homepage-data", dashboardController.getHomepageData);

module.exports = routes;

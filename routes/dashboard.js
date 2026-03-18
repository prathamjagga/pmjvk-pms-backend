const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

routes.get("/dashboard",authMiddleware,  dashboardController.getDashboard);
routes.get(
  "/financial-summary",
  dashboardController.getFinancialSummary
);

module.exports = routes;

const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const routes = require("express").Router();

routes.get("/dashboard", dashboardController.getDashboard);
routes.get(
  "/financial-summary",
  dashboardController.getFinancialSummary
);
routes.get(
  "/project-type-state-summary",
  dashboardController.getProjectTypeStateSummary
);
routes.get("/homepage-data", dashboardController.getHomepageData);
const oldPmjvkView = checkPermission("old-pmjvk", "view_old_pmjvk");

routes.get("/pmjvk-dashboard", authMiddleware, oldPmjvkView, dashboardController.getPmjvkDashboard);
routes.get(
  "/pmjvk-dashboard-sector-wise",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDashboardSectorWise
);
routes.get(
  "/pmjvk-dashboard-project-units-paginated",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDashboardProjectUnitsPaginated
);
routes.get(
  "/pmjvk-dashboard-header-data",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDashboardHeaderData
);

routes.get(
  "/pmjvk-dashboard-statewise-status-counts",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkStatewiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-districtwise-status-counts",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDistrictwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-yearwise-status-counts",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkYearwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-aspirational-block-counts",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkStatewiseAspirationalBlockCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-geotagged-breakdown",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkStatewiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-districtwise-geotagged-breakdown",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDistrictwiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-yearwise-uc-status",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkYearwiseUcStatus
);
routes.get(
  "/pmjvk-dashboard-mother-sanction",
  authMiddleware,
  oldPmjvkView,
  dashboardController.getPmjvkDashboardMotherSanction
);
routes.get(
  "/pfms-data-aggregates",
  authMiddleware,
  dashboardController.getPfmsDataAggregates
);
routes.post(
  "/sync-nigrani-geotag",
  authMiddleware,
  checkPermission("nigrani-dashboard", "view_dashboard_nigrani"),
  dashboardController.syncNigraniGeotag
);
routes.get(
  "/sync-nigrani-geotag/status",
  authMiddleware,
  checkPermission("nigrani-dashboard", "view_dashboard_nigrani"),
  dashboardController.getNigraniGeotagSyncStatusHandler
);
module.exports = routes;

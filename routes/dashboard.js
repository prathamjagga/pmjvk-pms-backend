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
routes.get("/pmjvk-dashboard", dashboardController.getPmjvkDashboard);
routes.get(
  "/pmjvk-dashboard-sector-wise",
  dashboardController.getPmjvkDashboardSectorWise
);
routes.get(
  "/pmjvk-dashboard-project-units-paginated",
  dashboardController.getPmjvkDashboardProjectUnitsPaginated
);
routes.get(
  "/pmjvk-dashboard-header-data",
  dashboardController.getPmjvkDashboardHeaderData
);

routes.get(
  "/pmjvk-dashboard-statewise-status-counts",
  dashboardController.getPmjvkStatewiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-districtwise-status-counts",
  dashboardController.getPmjvkDistrictwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-yearwise-status-counts",
  dashboardController.getPmjvkYearwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-aspirational-block-counts",
  dashboardController.getPmjvkStatewiseAspirationalBlockCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-geotagged-breakdown",
  dashboardController.getPmjvkStatewiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-districtwise-geotagged-breakdown",
  dashboardController.getPmjvkDistrictwiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-yearwise-uc-status",
  dashboardController.getPmjvkYearwiseUcStatus
);
routes.get(
  "/pmjvk-dashboard-mother-sanction",
  dashboardController.getPmjvkDashboardMotherSanction
);
routes.get(
  "/pfms-data-aggregates",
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

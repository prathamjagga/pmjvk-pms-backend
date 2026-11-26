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
routes.get("/pmjvk-dashboard", authMiddleware, dashboardController.getPmjvkDashboard);
routes.get(
  "/pmjvk-dashboard-sector-wise",
  authMiddleware,
  dashboardController.getPmjvkDashboardSectorWise
);
routes.get(
  "/pmjvk-dashboard-project-units-paginated",
  authMiddleware,
  dashboardController.getPmjvkDashboardProjectUnitsPaginated
);

routes.get(
  "/pmjvk-dashboard-statewise-status-counts",
  authMiddleware,
  dashboardController.getPmjvkStatewiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-districtwise-status-counts",
  authMiddleware,
  dashboardController.getPmjvkDistrictwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-yearwise-status-counts",
  authMiddleware,
  dashboardController.getPmjvkYearwiseStatusCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-aspirational-block-counts",
  authMiddleware,
  dashboardController.getPmjvkStatewiseAspirationalBlockCounts
);
routes.get(
  "/pmjvk-dashboard-statewise-geotagged-breakdown",
  authMiddleware,
  dashboardController.getPmjvkStatewiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-statewise-districtwise-blockwise-geotagged-breakdown",
  authMiddleware,
  dashboardController.getPmjvkStateDistrictBlockwiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-districtwise-geotagged-breakdown",
  authMiddleware,
  dashboardController.getPmjvkDistrictwiseGeotaggedBreakdown
);
routes.get(
  "/pmjvk-dashboard-yearwise-uc-status",
  authMiddleware,
  dashboardController.getPmjvkYearwiseUcStatus
);
routes.get(
  "/pmjvk-dashboard-mother-sanction",
  authMiddleware,
  dashboardController.getPmjvkDashboardMotherSanction
);
routes.get(
  "/pfms-data-aggregates",
  authMiddleware,
  dashboardController.getPfmsDataAggregates
);
routes.get(
  "/pmjvk-dashboard-summary",
  authMiddleware,
  dashboardController.getPmjvkDashboardSummary
);
routes.get(
  "/dashboard-dmwo",
  authMiddleware,
  dashboardController.getDmwoDashboard
);
routes.get(
  "/pmjvk-dashboard-yearwise-status-projects",
  authMiddleware,
  dashboardController.getPmjvkYearwiseStatusProjects
);
routes.get(
  "/pmjvk-dashboard-project-status-units",
  authMiddleware,
  dashboardController.getPmjvkProjectStatusUnits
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
routes.post(
  "/backfill-nigrani-attachments",
  authMiddleware,
  checkPermission("nigrani-dashboard", "view_dashboard_nigrani"),
  dashboardController.startBackfillNigraniAttachments
);
routes.get(
  "/backfill-nigrani-attachments/status",
  authMiddleware,
  checkPermission("nigrani-dashboard", "view_dashboard_nigrani"),
  dashboardController.getBackfillNigraniAttachmentsStatus
);
module.exports = routes;

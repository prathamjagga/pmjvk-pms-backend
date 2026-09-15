const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
// All project routes should be authenticated
routes.use(authMiddleware);

/** Onboarding view OR State Analytics OR Vouchers creation/editing flows. */
const PERMS_PROJECT_READ_OR_ANALYTICS = [
  ["project-onboarding", "view_projects_onboarding"],
  ["state-analytics", "view_projects_analytics"],
  ["state-analytics", "export_reports_analytics"],
  ["vouchers", "add_voucher"],
  ["vouchers", "edit_voucher"],
];

routes.get("/findAllProjects", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getAllProjects);
routes.get("/filterProject", projectController.searchProjects);
routes.patch(
  "/:id/saveSection",
  checkPermission("project-onboarding", "edit_project"),
  projectController.saveProjectSection
);
routes.post(
  "/documents",
  checkPermission("project-onboarding", "edit_project"),
  projectController.createProjectDocument
);
routes.post(
  "/init",
  checkPermission("project-onboarding", "create_project"),
  projectController.initProject
);
routes.post(
  "/submit-batch",
  checkPermission("project-onboarding", "edit_project"),
  projectController.submitProjectBatch
);
routes.post(
  "/save-financial-planning",
  checkPermission("project-onboarding", "edit_project"),
  projectController.saveFinancialPlanning
);
routes.post(
  "/:id/submit",
  checkPermission("project-onboarding", "edit_project"),
  projectController.submitProject
);
routes.post(
  "/:id/approve-or-reject",
  checkPermission("project-onboarding", "edit_project"),
  projectController.approveOrRejectProject
);
routes.post(
  "/:id/send-for-financial-planning",
  checkPermission("project-onboarding", "edit_project"),
  projectController.sendForFinancialPlanning
);
routes.get(
  "/dynamic-fields",
  checkPermission("project-onboarding", "view_projects_onboarding"),
  projectController.getProjectDynamicFields
);
// New route for project list dropdown (onboarding + State Analytics export uses this API)
routes.get("/list", projectController.getProjectList);
routes.get("/list-by-role", projectController.getProjectListByRole);
routes.get("/units-list-by-role", projectController.getUnitsListByRole);
routes.post("/mark-unmark-for-geotagging", projectController.markUnmarkForGeotagging);
routes.get("/mark-unmark-activity", projectController.getMarkUnmarkActivity);
routes.get(
  "/geotagging-eligible-units-summary",
  projectController.getGeotaggingEligibleUnitsSummary
);
routes.get(
  "/list-v2",
  checkPermission("project-onboarding", "view_projects_onboarding"),
  projectController.getProjectListV2
);
routes.get(
  "/display-statuses",
  checkPermission("project-onboarding", "view_projects_onboarding"),
  projectController.getProjectDisplayStatuses
);

// New route for project financial info (same callers as /list for analytics flows)
routes.get(
  "/financial-info",
  projectController.getProjectFinancialInfo
);

// Project milestones by projectId (dropdown access for onboarding, state analytics, or voucher workflows)
const PERMS_MILESTONE_DROPDOWN = [
  ["project-onboarding", "view_projects_onboarding"],
  ["state-analytics", "milestones_analytics"],
  ["vouchers", "add_voucher"],
  ["vouchers", "edit_voucher"],
];
routes.get(
  "/milestones",
  checkPermission.any(PERMS_MILESTONE_DROPDOWN),
  projectController.getProjectMilestones
);

// Project milestones list with pagination, search, and filters
const PERMS_MILESTONE_READ = [
  ["project-onboarding", "view_projects_onboarding"],
  ["state-analytics", "milestones_analytics"],
];
routes.get(
  "/milestones/list",
  checkPermission.any(PERMS_MILESTONE_READ),
  projectController.getMilestoneList
);

routes.post(
  "/assign-officer",
  projectController.assignOfficer
);
routes.post(
  "/remove-officers",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.removeOfficers
);
routes.post(
  "/remove-field-officer-assignments-for-project",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.removeFieldOfficerAssignmentsForProject
);
routes.post(
  "/remove-field-officer-assignments-for-unit",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.removeFieldOfficerAssignmentsForUnit
);
routes.get(
  "/assignable-units",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.getAssignableUnitsForProject
);
routes.get(
  "/assigned-units",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.getAssignedUnitsForUser
);
routes.post(
  "/assign-field-officer",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.assignFieldOfficer
);
routes.post(
  "/edit-field-officer",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.editFieldOfficer
);
routes.get(
  "/project-assignments",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.getProjectAssignments
);
routes.get(
  "/user-assignments",
  checkPermission("officer-assignment", "project_assignment"),
  projectController.getAssignmentsForUser
);

// New route for returning incomplete projects by state
routes.get("/getProjectByState", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getIncompleteProjectsByState);
routes.get("/unit-attachments", projectController.getProjectUnitAttachments);
routes.get("/unit-details/:id", projectController.getUnitDetails);
routes.get("/get/:id(*)", projectController.getProject);

module.exports = routes;

const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const cpoDashboardScope = require("../middlewares/cpoDashboardScope");

routes.use(authMiddleware);

const requireOfficerAssignment = checkPermission(
  "officer-assignment",
  "project_assignment"
);

routes.get("/findAllProjects", projectController.getAllProjects);
routes.get("/filterProject", projectController.searchProjects);
routes.patch("/:id/saveSection", projectController.saveProjectSection);
routes.put(
  "/:id/major-initiative-types",
  projectController.updateProjectMajorInitiativeTypes
);
routes.post("/documents", projectController.createProjectDocument);
routes.post("/init", projectController.initProject);
routes.post("/submit-batch", projectController.submitProjectBatch);
routes.post("/save-financial-planning", projectController.saveFinancialPlanning);
routes.post("/:id/submit", projectController.submitProject);
routes.post("/:id/approve-or-reject", projectController.approveOrRejectProject);
routes.post(
  "/:id/send-for-financial-planning",
  projectController.sendForFinancialPlanning
);
routes.get("/dynamic-fields", projectController.getProjectDynamicFields);
routes.get("/list", projectController.getProjectList);
routes.get("/list-by-role", projectController.getProjectListByRole);
routes.get(
  "/units-list-by-role",
  cpoDashboardScope,
  projectController.getUnitsListByRole
);
routes.post("/mark-unmark-for-geotagging", projectController.markUnmarkForGeotagging);
routes.get("/mark-unmark-activity", projectController.getMarkUnmarkActivity);
routes.get(
  "/geotagging-eligible-units-summary",
  projectController.getGeotaggingEligibleUnitsSummary
);
routes.get("/list-v2", projectController.getProjectListV2);
routes.get("/display-statuses", projectController.getProjectDisplayStatuses);
routes.get("/financial-info", projectController.getProjectFinancialInfo);
routes.get("/milestones", projectController.getProjectMilestones);
routes.get("/milestones/list", projectController.getMilestoneList);

routes.post("/assign-officer", projectController.assignOfficer);
routes.post("/remove-officers", requireOfficerAssignment, projectController.removeOfficers);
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
  requireOfficerAssignment,
  projectController.assignFieldOfficer
);
routes.post(
  "/edit-field-officer",
  requireOfficerAssignment,
  projectController.editFieldOfficer
);
routes.get(
  "/project-assignments",
  requireOfficerAssignment,
  projectController.getProjectAssignments
);
routes.get(
  "/user-assignments",
  requireOfficerAssignment,
  projectController.getAssignmentsForUser
);

routes.get("/getProjectByState", projectController.getIncompleteProjectsByState);
routes.get("/unit-attachments", projectController.getProjectUnitAttachments);
routes.get("/unit-details/:id", projectController.getUnitDetails);
routes.get("/get/:id(*)", projectController.getProject);

module.exports = routes;

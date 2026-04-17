const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const { validate } = require("../validations");
const {
  createProjectSchema,
  updateProjectSchema,
} = require("../validations/projects");

// All project routes should be authenticated
routes.use(authMiddleware);

routes.get("/findAllProjects", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getAllProjects);
routes.get("/get/:id", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getProject);
routes.post(
  "/create",
  checkPermission("project-onboarding", "create_project"),
  validate(createProjectSchema),
  projectController.createProject
);
routes.put(
  "/update/:id",
  checkPermission("project-onboarding", "edit_project"),
  validate(updateProjectSchema),
  projectController.updateProject
);

// New route for project list dropdown (onboarding + State Analytics export uses this API)
routes.get(
  "/list",
  checkPermission.any([
    ["project-onboarding", "view_projects_onboarding"],
    ["state-analytics", "view_projects_analytics"],
    ["state-analytics", "export_reports_analytics"],
  ]),
  projectController.getProjectList
);

// New route for project financial info
routes.get("/financial-info", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getProjectFinancialInfo);

// Project milestones by projectId
routes.get("/milestones", authMiddleware, checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getProjectMilestones);

// New route for returning incomplete projects by state
routes.get("/getProjectByState", checkPermission("project-onboarding", "view_projects_onboarding"), projectController.getIncompleteProjectsByState);

module.exports = routes;

const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const { validate } = require("../validations");
const authMiddleware = require("../middlewares/authMiddleware");
const {
  createProjectSchema,
  updateProjectSchema,
} = require("../validations/projects");

routes.get("/findAllProjects", projectController.getAllProjects);
routes.get("/get/:id", projectController.getProject);
routes.post(
  "/create",
  validate(createProjectSchema),
  projectController.createProject
);
routes.put(
  "/update/:id",
  validate(updateProjectSchema),
  projectController.updateProject
);

// New route for project list dropdown
routes.get("/list", projectController.getProjectList);

// New route for project financial info
routes.get("/financial-info", projectController.getProjectFinancialInfo);

// Project milestones by projectId
routes.get("/milestones", authMiddleware, projectController.getProjectMilestones);

// New route for returning incomplete projects by state
routes.get("/getProjectByState", projectController.getIncompleteProjectsByState);

module.exports = routes;

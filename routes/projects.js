const projectController = require("../controllers/projectController");
const routes = require("express").Router();

routes.get("/findAllProjects", projectController.getAllProjects);
routes.get("/get/:id", projectController.getProject);
routes.post("/create", projectController.createProject);
routes.put("/update/:id", projectController.updateProject);

// New route for project list dropdown
routes.get("/list", projectController.getProjectList);

// New route for project financial info
routes.get("/financial-info", projectController.getProjectFinancialInfo);

module.exports = routes;

const projectController = require("../controllers/projectController");
const routes = require("express").Router();

routes.get("/findAllProjects", projectController.getAllProjects);
routes.post("/create", projectController.createProject);
routes.put("/update/:id", projectController.updateProject);

module.exports = routes;

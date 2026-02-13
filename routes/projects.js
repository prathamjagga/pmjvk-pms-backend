const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.get("/findAllProjects", projectController.getAllProjects);
routes.post("/create", projectController.createProject);
routes.put("/update/:id", projectController.updateProject);

module.exports = routes;

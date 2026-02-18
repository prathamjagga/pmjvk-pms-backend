const projectController = require("../controllers/projectController");
const routes = require("express").Router();

routes.get("/findAllProjects", projectController.getAllProjects);

module.exports = routes;

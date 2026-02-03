const projectController = require("../controllers/projectController");
const routes = require("express").Router();
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.get("/findAllProjects",projectController.getAllProjects);


module.exports = routes;

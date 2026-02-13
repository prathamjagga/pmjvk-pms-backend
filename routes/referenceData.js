const referenceDataController = require("../controllers/referenceDataController");
const routes = require("express").Router();

routes.get("/projects-form-dropdowns", referenceDataController.getProjectsFormDropdowns);

module.exports = routes;

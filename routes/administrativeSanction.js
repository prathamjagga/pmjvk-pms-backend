const administrativeSanctionController = require("../controllers/administrativeSanctionController");
const routes = require("express").Router();

routes.post("/submit", administrativeSanctionController.submit);

module.exports = routes;

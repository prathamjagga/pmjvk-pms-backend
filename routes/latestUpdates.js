const latestUpdateController = require("../controllers/latestUpdateController");
const routes = require("express").Router();

routes.get("/", latestUpdateController.getAllLatestUpdates);

module.exports = routes;


const masterController = require("../controllers/masterDataController");
const routes = require("express").Router();

routes.get("/getAllSectors", masterController.getAllSectors);


module.exports = routes;

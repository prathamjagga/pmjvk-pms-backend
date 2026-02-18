const masterController = require("../controllers/masterDataController");
const routes = require("express").Router();

routes.get("/getAllSectors", masterController.getAllSectors);
routes.get("/getAllProjectSchemes", masterController.getAllProjectSchemes);
routes.get("/getAllProjectTypes", masterController.getAllProjectTypes);
routes.get("/getAllPromoterTypes", masterController.getAllPromoterTypes);
routes.get("/getAllTenderTypes", masterController.getAllTenderTypes);
routes.get("/getAllTenderStatuses", masterController.getAllTenderStatuses);


module.exports = routes;

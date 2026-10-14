"use strict";

const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const gatishaktiIpAccess = require("../middlewares/gatishaktiIpAccess");
const gatishaktiController = require("../controllers/gatishaktiController");

routes.get("/unit-list", gatishaktiIpAccess, gatishaktiController.getUnitList);
// (*) so unitCodes with slashes (e.g. AMUED20200001/1) are captured
routes.get("/unit-data/:unitCode(*)", gatishaktiController.getUnitData);

module.exports = routes;

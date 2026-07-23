"use strict";

const routes = require("express").Router();
const gatishaktiController = require("../controllers/gatishaktiController");

// (*) so unitCodes with slashes (e.g. AMUED20200001/1) are captured
routes.get("/unit-data/:unitCode(*)", gatishaktiController.getUnitData);

module.exports = routes;

const dashboardController = require("../controllers/dashboardController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

routes.get("/",authMiddleware,  dashboardController.getDashboard);

module.exports = routes;

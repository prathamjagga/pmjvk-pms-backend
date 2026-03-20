const announcementController = require("../controllers/announcementController");
const routes = require("express").Router();

routes.get("/", announcementController.getAllAnnouncements);

module.exports = routes;


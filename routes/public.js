const express = require("express");
const routes = express.Router();
const publicGalleryController = require("../controllers/publicGalleryController");

// No auth middleware — these are publicly accessible endpoints
routes.get("/gallery", publicGalleryController.getGallery);

module.exports = routes;

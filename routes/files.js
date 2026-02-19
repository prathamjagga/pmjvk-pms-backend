const fileController = require("../controllers/fileController");
const { getGenericFileUpload } = require("../middlewares/uploadFiles");
const routes = require("express").Router();

// Generic file upload route - returns public URL of uploaded file
routes.post("/upload", getGenericFileUpload(), fileController.uploadFile);

module.exports = routes;

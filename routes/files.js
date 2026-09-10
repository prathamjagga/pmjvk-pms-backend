const fileController = require("../controllers/fileController");
const { getGenericFileUpload } = require("../middlewares/uploadFiles");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

routes.use(authMiddleware);

// Generic file upload route - returns public URL of uploaded file
routes.post("/upload", getGenericFileUpload(), fileController.uploadFile);

module.exports = routes;

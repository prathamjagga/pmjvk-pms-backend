const userController = require("../controllers/userController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const {getProfileUpload} = require("../middlewares/uploadFiles");

routes.post("/updateProfile",authMiddleware,getProfileUpload(),userController.updateProfile);
module.exports = routes;

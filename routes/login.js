const loginController = require("../controllers/loginController");
const routes = require("express").Router();
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.post("/login", loginController.login);
routes.post("/webLogin", loginController.webLogin);
routes.post("/verifyOtp", loginController.verifyOtp);
routes.post("/generateCaptcha", loginController.generateCaptcha);


module.exports = routes;

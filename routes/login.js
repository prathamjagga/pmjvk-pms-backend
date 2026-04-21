const loginController = require("../controllers/loginController");
const verifyRecaptcha = require("../middlewares/recaptchaMiddleware");
const routes = require("express").Router();
const {
  resPaginationDoc,
  resFound,
  resServerError,
} = require("../utils/response");

routes.post("/login", loginController.login);
routes.post("/webLogin", verifyRecaptcha, loginController.webLogin);
routes.post("/verifyOtp", loginController.verifyOtp);


module.exports = routes;

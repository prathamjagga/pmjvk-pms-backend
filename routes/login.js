const loginController = require("../controllers/loginController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

routes.post("/login", loginController.login);
routes.post("/webLogin", loginController.webLogin);
routes.post("/verifyOtp", loginController.verifyOtp);
routes.post("/generateCaptcha", loginController.generateCaptcha);
routes.post(
  "/generateMagicLink",
  authMiddleware,
  checkPermission("user-management", "edit_user"),
  loginController.generateMagicLink
);
routes.get("/magicLogin", loginController.magicLogin);

module.exports = routes;

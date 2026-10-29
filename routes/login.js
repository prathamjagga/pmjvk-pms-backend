const loginController = require("../controllers/loginController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");
const { webLoginLimiter, otpRequestIpLimiter } = require("../middlewares/rateLimiter");

// Case IV: expose public key so the client can encrypt credentials before sending
routes.get("/getPublicKey", loginController.getPublicKey);

// Case XXII: one-time nonce to bind encrypted payload — prevents replay/pass-the-hash
routes.get("/nonce", loginController.getLoginNonce);

// Case II: IP-based rate limiting applied to all unauthenticated login/OTP endpoints
routes.post("/login", otpRequestIpLimiter, loginController.login);
routes.post("/webLogin", webLoginLimiter, loginController.webLogin);
routes.post("/verifyOtp", loginController.verifyOtp);
// Integration login: username/email + password → Bearer token in body (no captcha)
routes.post("/token", webLoginLimiter, loginController.apiToken);
routes.post("/generateCaptcha", loginController.generateCaptcha);
routes.post("/forgotPassword", loginController.forgotPassword);
routes.post("/verifyForgotPasswordOtp", loginController.verifyForgotPasswordOtp);
routes.post("/resetPassword", loginController.resetPassword);
routes.post(
  "/generateMagicLink",
  authMiddleware,
  checkPermission("user-management", "edit_user"),
  loginController.generateMagicLink
);
routes.get("/magicLogin", loginController.magicLogin);

// Case VII: logout invalidates the token via Redis blacklist.
// No authMiddleware — inactivity timeout must not block logout so the token always gets
// blacklisted. JWT signature is verified inside the controller instead.
routes.post("/logout", loginController.logout);

// Case I Part 2: returns the current user from DB using the JWT's userId.
// Frontend calls this immediately after login and on every page load to populate
// pmjvk_user from a server-authenticated source (not the manipulable response body).
routes.get("/me", authMiddleware, loginController.getMe);

module.exports = routes;

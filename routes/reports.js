const reportController = require("../controllers/reportController");
const routes = require("express").Router();
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

routes.use(authMiddleware);
routes.get("/", checkPermission("reports", "view_reports"), reportController.getCustomReport);

module.exports = routes;

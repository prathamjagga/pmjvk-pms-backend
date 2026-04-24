const notificationController = require("../controllers/notificationController");
const authMiddleware = require("../middlewares/authMiddleware");
const routes = require("express").Router();

routes.post("/", authMiddleware, notificationController.createNotification);
routes.get("/me", authMiddleware, notificationController.getMyNotifications);
routes.get("/me/unread-count", authMiddleware, notificationController.getMyUnreadCount);
routes.put("/me/read-all", authMiddleware, notificationController.markAllNotificationsRead);
routes.put("/:id/read", authMiddleware, notificationController.markNotificationRead);

module.exports = routes;

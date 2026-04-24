const notificationService = require("../services/notificationService");
const {
  resServerError,
  resDocCreated,
  resFound,
  resReqProcessed,
  resNotFound,
  resReqError,
} = require("../utils/response");

const createNotification = async (req, res) => {
  try {
    const actorId = req?.user?.userId;
    const {
      userId,
      title,
      message,
      type,
      entityType,
      entityId,
      meta,
    } = req.body;

    if (!userId || !title || !message) {
      return resReqError(res, "userId, title and message are required");
    }

    const notification = await notificationService.createNotification({
      userId,
      title,
      message,
      type,
      entityType,
      entityId,
      meta,
      createdBy: actorId,
      updatedBy: actorId,
    });

    return resDocCreated(res, notification);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getMyNotifications = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    const result = await notificationService.getUserNotifications(userId, req.query);
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getMyUnreadCount = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    const unreadCount = await notificationService.getUnreadCount(userId);
    return resFound(res, { unreadCount });
  } catch (error) {
    return resServerError(res, error);
  }
};

const markNotificationRead = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    const { id } = req.params;
    const result = await notificationService.markAsRead(id, userId);
    return resReqProcessed(res, "Notification marked as read", result);
  } catch (error) {
    if (error.message === "Notification not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    await notificationService.markAllAsRead(userId);
    return resReqProcessed(res, "All notifications marked as read", null);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  createNotification,
  getMyNotifications,
  getMyUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
};

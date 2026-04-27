const db = require("../models");

class NotificationService {
  async createNotification(payload) {
    return db.notifications.create(payload);
  }

  async getUserNotifications(userId, query = {}) {
    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const limit = Math.max(parseInt(query.limit, 10) || 20, 1);
    const offset = (page - 1) * limit;
    const where = {
      userId,
      isActive: true,
    };

    if (query.isRead !== undefined) {
      where.isRead = String(query.isRead).toLowerCase() === "true";
    }

    const { count, rows } = await db.notifications.findAndCountAll({
      where,
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    return {
      data: rows,
      pagination: {
        total: count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  async markAsRead(id, userId) {
    const notification = await db.notifications.findOne({
      where: { Id: id, userId, isActive: true },
    });

    if (!notification) {
      throw new Error("Notification not found");
    }

    if (!notification.isRead) {
      await notification.update({
        isRead: true,
        readAt: new Date(),
        updatedBy: userId,
      });
    }

    return notification;
  }

  async markAllAsRead(userId) {
    await db.notifications.update(
      {
        isRead: true,
        readAt: new Date(),
        updatedBy: userId,
      },
      {
        where: {
          userId,
          isActive: true,
          isRead: false,
        },
      }
    );
  }

  async getUnreadCount(userId) {
    return db.notifications.count({
      where: {
        userId,
        isActive: true,
        isRead: false,
      },
    });
  }

  async createManyNotifications(payloads = []) {
    if (!Array.isArray(payloads) || payloads.length === 0) {
      return [];
    }
    return db.notifications.bulkCreate(payloads);
  }

  async notifyUsers({
    userIds = [],
    title,
    message,
    type,
    entityType,
    entityId,
    meta,
    createdBy,
    updatedBy,
  }) {
    const uniqueUserIds = Array.from(
      new Set((userIds || []).filter((id) => !!id))
    );

    if (uniqueUserIds.length === 0) {
      return [];
    }

    const payloads = uniqueUserIds.map((userId) => ({
      userId,
      title,
      message,
      type,
      entityType,
      entityId,
      meta: meta || null,
      createdBy: createdBy || null,
      updatedBy: updatedBy || null,
    }));

    return this.createManyNotifications(payloads);
  }

  async notifyAllActiveUsers({
    title,
    message,
    type,
    entityType,
    entityId,
    meta,
    createdBy,
    updatedBy,
    excludeUserIds = [],
  }) {
    const users = await db.users.findAll({
      where: { isActive: true },
      attributes: ["Id"],
    });

    const excluded = new Set((excludeUserIds || []).filter(Boolean));
    const payloads = users
      .map((user) => user.Id)
      .filter((userId) => !excluded.has(userId))
      .map((userId) => ({
        userId,
        title,
        message,
        type,
        entityType,
        entityId,
        meta: meta || null,
        createdBy: createdBy || null,
        updatedBy: updatedBy || null,
      }));

    if (payloads.length === 0) {
      return [];
    }

    return this.createManyNotifications(payloads);
  }
}

module.exports = new NotificationService();

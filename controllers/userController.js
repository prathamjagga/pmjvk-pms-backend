"use strict";

const bcrypt = require("bcryptjs");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resReqError,
} = require("../utils/response");
const userService = require("../services/userService");
const db = require("../models");
const { encryptObject } = require("../utils/crypto");
const notificationService = require("../services/notificationService");
const { changePasswordSchema } = require("../validations/users");


const updateProfile = async (req, res) => {
  try {
    const userId = req.user?.userId;

    if (!userId) return resReqError(res, "User not authenticated");

    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");

    let profilePic = user.profilePath;
    if (req.file) {
      profilePic = req.file.path;
    }

    await user.update({
      profilePath: profilePic
    });

    return resFound(res,"Profile updated successfully");
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const createUser = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const payload = req.validatedBody || req.body;
    const user = await userService.createUser(payload, actorId);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "User Created",
        message: `A new user "${user?.name || user?.username || user?.Id}" was created.`,
        type: "USER_CREATED",
        entityType: "USER",
        entityId: user?.Id,
        meta: { username: user?.username || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create user creation notifications:", notificationError);
    }
    // const encryptedData = await encryptObject(
    //   user,
    //   process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    // );
    return resDocCreated(res, user);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message);
    }
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    return resServerError(res, error);
  }
};

const updateUser = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { id } = req.params;
    const payload = req.validatedBody || req.body;
    const user = await userService.updateUser(id, payload, actorId);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "User Updated",
        message: `User "${user?.name || user?.username || id}" was updated.`,
        type: "USER_UPDATED",
        entityType: "USER",
        entityId: id,
        meta: { username: user?.username || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create user update notifications:", notificationError);
    }
    // const encryptedData = await encryptObject(
    //   user,
    //   process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    // );
    return resDocUpdated(res, user);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message, [{message: error.message}]);
    }
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    return resServerError(res, error);
  }
};

const changeUserActiveStatus = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { userId, isActive } = req.validatedBody || req.body;
    const result = await userService.changeUserActiveStatus(userId, isActive);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: isActive ? "User Activated" : "User Deactivated",
        message: `User ${userId} has been ${isActive ? "activated" : "deactivated"}.`,
        type: isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        entityType: "USER",
        entityId: userId,
        meta: { isActive: !!isActive },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create user status notifications:", notificationError);
    }
    return resFound(res, result);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await userService.getUserById(id);
    // const encryptedUser = await encryptObject(
    //   user,
    //   process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    // );
    return resFound(res, user);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getCountsByRole = async (req, res) => {
  try {
    const { isActive, officer } = req.query;
    const actorId = req?.user?.userId || req?.user?.id || null;
    const data = await userService.getCountsByRole(actorId, { isActive, officer });
    // const encryptedData = await encryptObject(
    //   data,
    //   process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    // );
    return resFound(res, data);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllUsers = async (req, res) => {
  try {
    const { page = 1, size = 10, search, roleId, stateId, districtId, isActive, officer } = req.query;
    const actorId = req?.user?.userId || req?.user?.id || null;

    const result = await userService.getAllUsers({
      page,
      size,
      search,
      roleId,
      stateId,
      districtId,
      isActive,
      officer,
      actorId,
    });

    // const encryptedData = await encryptObject(
    //   result.data,
    //   process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    // );
    return resFound(res, {
      ...result,
      data: result.data,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Case XVIII: allow authenticated users to change their own password.
const changePassword = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    let parsed;
    try {
      parsed = changePasswordSchema.parse(req.body);
    } catch (err) {
      return resReqError(
        res,
        "Validation Error(s)",
        err.issues?.map((i) => ({ message: i.message })) || []
      );
    }

    const { currentPassword, newPassword } = parsed;

    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");

    // Verify current password
    let currentValid = false;
    if (user.passwordHash) {
      if (user.passwordHash.startsWith("$2")) {
        currentValid = await bcrypt.compare(currentPassword, user.passwordHash);
      } else {
        currentValid = user.passwordHash === currentPassword;
      }
    }
    if (!currentValid) return resReqError(res, "Current password is incorrect");

    // Prevent reuse of the same password
    const isSamePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (isSamePassword) return resReqError(res, "New password must be different from the current password");

    const saltRounds = 10;
    const newHash = await bcrypt.hash(newPassword, saltRounds);
    await user.update({ passwordHash: newHash });

    return resFound(res, { message: "Password changed successfully" });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {
  updateProfile,
  createUser,
  updateUser,
  changeUserActiveStatus,
  getUserById,
  getCountsByRole,
  getAllUsers,
  changePassword,
};

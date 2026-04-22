"use strict";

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


const updateProfile = async (req, res) => {
  try {
    const userId = req.user?.userId;

    if (!userId) return resReqError(res, "User not authenticated");

    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");
console.log("user----",user)
    let profilePic = user.profilePath;
console.log("file----",req.file)
    if (req.file) {
      profilePic = req.file.path;
    }

    await user.update({
      profilePath: await encryptStringWithPublicKey(profilePic, process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY),
    });

    return resFound(res,"Profile updated successfully");
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const createUser = async (req, res) => {
  try {
    const payload = req.validatedBody || req.body;
    const user = await userService.createUser(payload);
    const encryptedData = await encryptObject(
      user,
      process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    );
    return resDocCreated(res, encryptedData);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const payload = req.validatedBody || req.body;
    const user = await userService.updateUser(id, payload);
    const encryptedData = await encryptObject(
      user,
      process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    );
    return resDocUpdated(res, encryptedData);
  } catch (error) {
    console.error(error);
    if (error.isValidation) {
      return resReqError(res, error.message, [{message: error.message}]);
    }
    return resServerError(res, error);
  }
};

const changeUserActiveStatus = async (req, res) => {
  try {
    const { userId, isActive } = req.validatedBody || req.body;
    const result = await userService.changeUserActiveStatus(userId, isActive);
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
    const encryptedUser = await encryptObject(
      user,
      process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    );
    return resFound(res, encryptedUser);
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
    const data = await userService.getCountsByRole();
    const encryptedData = await encryptObject(
      data,
      process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    );
    return resFound(res, encryptedData);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllUsers = async (req, res) => {
  try {
    const { page = 1, size = 10, search, roleId } = req.query;

    const result = await userService.getAllUsers({
      page,
      size,
      search,
      roleId,
    });

    const encryptedData = await encryptObject(
      result.data,
      process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY
    );
    return resFound(res, {
      ...result,
      data: encryptedData,
    });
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
};

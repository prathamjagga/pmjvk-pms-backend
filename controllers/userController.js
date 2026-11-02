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
const { encryptObject, encryptStringWithPublicKey, decryptStringWithPrivateKey } = require("../utils/crypto");
const notificationService = require("../services/notificationService");
const { changePasswordSchema } = require("../validations/users");
const { checkContextualPassword, isPasswordReused, buildUpdatedHistory } = require("../utils/passwordPolicy");
const { auditLog } = require("../utils/auditLogger");
const redisService = require("../utils/redisService");
const FormData = require("form-data");
const axios = require("axios");
const FILE_SERVER_URL = process.env.FILE_SERVER_URL;

// const updateProfile = async (req, res) => {
//   try {
//     const userId = req.user?.userId;

//     if (!userId) return resReqError(res, "User not authenticated");

//     const user = await db.users.findByPk(userId);
//     if (!user) return resReqError(res, "User not found");

//     let profilePic = user.profilePath;
//     if (req.file) {
//       profilePic = req.file.path;
//     }

//     await user.update({
//       profilePath: profilePic
//     });

//     return resFound(res,"Profile updated successfully");
//   } catch (error) {
//     console.error(error);
//     return resServerError(res, error);
//   }
// };

const updateProfile = async (req, res) => {
  try {
    const userId = req.user?.userId;
 console.log("user------------",userId)
    if (!userId) return resReqError(res, "User not authenticated");
 
    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");
 
    let profilePic = user.profilePath;
 
    if (req.file) {
      // -----------------------------
      // Forward profile pic to file-server microservice (same pattern
      // as uploadMilestoneFiles — buffer only, nothing written to disk here)
      // -----------------------------
      const formData = new FormData();
      formData.append("location", "profile");
      formData.append("keys", JSON.stringify([userId])); // must be BEFORE file fields
 
      formData.append(req.file.fieldname, req.file.buffer, {
        filename: req.file.originalname,
        contentType: req.file.mimetype,
      });
 
      let uploadedFiles = [];
      try {
        const response = await axios.post(`${FILE_SERVER_URL}/uploadFiles`, formData, {
          headers: formData.getHeaders(),
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
        });
        uploadedFiles = response.data.files; // [{ fieldname, originalname, path }]
      } catch (err) {
        console.error("File server upload failed:", err.message);
        return resServerError(res, new Error("Failed to upload profile picture to file server"));
      }
 
      const uploaded = uploadedFiles[0];
      if (!uploaded?.path) {
        return resServerError(res, new Error("File server did not return a path for the profile picture"));
      }
 
      profilePic = uploaded.path; // e.g. /uploads/profile/<userId>/169...png
    }
 
    await user.update({
      profilePath: profilePic
    });
 
    return resFound(res, "Profile updated successfully");
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};


const needsDecrypt = (s) =>
  typeof s === "string" && (s.startsWith("eyJ") || s.startsWith("forge:"));

const decryptPasswordField = async (raw) => {
  if (!raw || !needsDecrypt(raw)) return raw;
  try {
    return await decryptStringWithPrivateKey(raw, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY);
  } catch {
    throw Object.assign(new Error("Invalid encrypted password payload"), { isValidation: true });
  }
};

const createUser = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const payload = { ...(req.validatedBody || req.body) };
    if (payload.password) payload.password = await decryptPasswordField(payload.password);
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
    const payload = { ...(req.validatedBody || req.body) };
    if (payload.password) payload.password = await decryptPasswordField(payload.password);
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

const softDeleteUser = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const userId = req.params.id;
    const result = await userService.softDeleteUser(userId, actorId);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "User Deleted",
        message: `User ${userId} has been soft-deleted.`,
        type: "USER_DELETED",
        entityType: "USER",
        entityId: userId,
        meta: { isDeleted: 1 },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create user delete notification:", notificationError);
    }
    return resFound(res, result);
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

const getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await userService.getUserById(id);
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

    return resFound(res, {
      ...result,
      data: result.data,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const changePassword = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const needsDecrypt = (s) => typeof s === "string" && (s.startsWith("eyJ") || s.startsWith("forge:"));
    let rawCurrent = req.body?.currentPassword;
    let rawNew = req.body?.newPassword;
    try {
      if (needsDecrypt(rawCurrent))
        rawCurrent = await decryptStringWithPrivateKey(rawCurrent, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY);
      if (needsDecrypt(rawNew))
        rawNew = await decryptStringWithPrivateKey(rawNew, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY);
    } catch {
      return resReqError(res, "Invalid encrypted payload");
    }

    let parsed;
    try {
      parsed = changePasswordSchema.parse({ currentPassword: rawCurrent, newPassword: rawNew });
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

    if (!user.passwordHash) {
      return resReqError(res, "No password set for this account. Please use Forgot Password.");
    }

    let currentValid = false;
    if (user.passwordHash.startsWith("$2")) {
      currentValid = await bcrypt.compare(currentPassword, user.passwordHash);
    } else {
      // Legacy plaintext hash — compare and immediately rehash with bcrypt
      currentValid = user.passwordHash === currentPassword;
      if (currentValid) {
        await user.update({ passwordHash: await bcrypt.hash(currentPassword, 10) });
      }
    }
    if (!currentValid) return resReqError(res, "Current password is incorrect");

    // Case XI: contextual string check (username in password)
    const decryptedUsername = user.username?.startsWith("eyJ")
      ? null
      : user.username;
    const contextErr = checkContextualPassword(newPassword, decryptedUsername);
    if (contextErr) return resReqError(res, contextErr);

    // Case XI: password reuse check — current hash + last 5 history hashes
    const allHashes = [
      user.passwordHash,
      ...(Array.isArray(user.passwordHistory) ? user.passwordHistory : []),
    ];
    if (await isPasswordReused(newPassword, allHashes)) {
      return resReqError(res, "You cannot reuse any of your last 5 passwords.");
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const updatedHistory = buildUpdatedHistory(
      user.passwordHash,
      user.passwordHistory
    );
    await user.update({ passwordHash: newHash, passwordHistory: updatedHistory });

    // Invalidate all existing sessions: tokens issued before this moment will be rejected
    const pwChangeTtl = 86400; // 24 h — covers the maximum JWT lifetime
    await redisService.set(`user:pw_changed:${userId}`, Math.floor(Date.now() / 1000), pwChangeTtl);

    auditLog("PASSWORD_CHANGE", { userId, ip: req.ip });
    return resFound(res, { message: "Password changed successfully" });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const isFieldTakenByOther = async (fieldName, targetValue, excludeUserId) =>
  Boolean(
    await userService.findUserByUniqueField(fieldName, targetValue, excludeUserId)
  );

// First-time profile completion for migrated legacy users.
// Called immediately after OTP login when requiresProfileCompletion === true.
// Sets firstName, lastName, username, and a new bcrypt password, then invalidates
// the current session so the user must re-login with their new credentials.
const completeProfile = async (req, res) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const user = await db.users.findByPk(userId);
    if (!user) return resReqError(res, "User not found");

    // Only legacy users who haven't completed their profile can call this
    if (!user.legacyId || user.firstName) {
      return resReqError(res, "Profile completion is not required for this account");
    }

    const needsDecrypt = (s) =>
      typeof s === "string" && (s.startsWith("eyJ") || s.startsWith("forge:"));

    let { firstName, lastName, username, password, phoneNumber, email } = req.body;

    try {
      if (needsDecrypt(password))
        password = await decryptStringWithPrivateKey(
          password,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      if (needsDecrypt(username))
        username = await decryptStringWithPrivateKey(
          username,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      if (needsDecrypt(phoneNumber))
        phoneNumber = await decryptStringWithPrivateKey(
          phoneNumber,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      if (needsDecrypt(email))
        email = await decryptStringWithPrivateKey(
          email,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
    } catch {
      return resReqError(res, "Decryption error");
    }

    if (!firstName?.trim()) return resReqError(res, "First name is required");
    if (!lastName?.trim()) return resReqError(res, "Last name is required");
    if (!username?.trim()) return resReqError(res, "Username is required");
    if (!password) return resReqError(res, "Password is required");
    if (password.length < 8) return resReqError(res, "Password must be at least 8 characters");

    // Mobile number and email are always collected on this one-time form so every
    // migrated legacy user leaves it with verified, up-to-date contact details.
    if (!phoneNumber?.trim()) return resReqError(res, "Phone number is required");
    if (!/^\d{10}$/.test(phoneNumber.trim())) return resReqError(res, "Please enter a valid 10-digit phone number");
    if (await isFieldTakenByOther("phoneNumber", phoneNumber, userId)) {
      return resReqError(res, "This phone number is already registered with another account");
    }

    if (!email?.trim()) return resReqError(res, "Email is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return resReqError(res, "Please enter a valid email address");
    if (await isFieldTakenByOther("email", email, userId)) {
      return resReqError(res, "This email is already registered with another account");
    }

    // Username uniqueness check (excluding self), covering encrypted usernames too
    if (await isFieldTakenByOther("username", username, userId)) {
      return resReqError(res, "Username already taken, please choose another");
    }

    const contextErr = checkContextualPassword(password, username.trim());
    if (contextErr) return resReqError(res, contextErr);

    const newHash = await bcrypt.hash(password, 10);
    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    const encryptedPhone = publicKey
      ? await encryptStringWithPublicKey(phoneNumber.trim(), publicKey)
      : phoneNumber.trim();

    const updatePayload = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      username: username.trim(),
      email: email.trim(),
      phoneNumber: encryptedPhone,
      passwordHash: newHash,
      passwordHistory: [],
    };

    await user.update(updatePayload);

    // authMiddleware caches the incomplete flag for 5 min — drop it so the new session isn't 403'd
    if (redisService.isConnected()) {
      try { await redisService.del(`user:profileIncomplete:${userId}`); } catch { /* ignore */ }
    }

    // Invalidate the current session — user must re-login with new credentials
    const authHeader = req.headers["authorization"];
    const token = authHeader?.split(" ")[1];
    if (token) {
      const crypto = require("crypto");
      let decoded = null;
      try {
        const jwt = require("jsonwebtoken");
        decoded = jwt.verify(token, process.env.JWT_SECRET, { ignoreExpiration: true });
      } catch { /* ignore */ }
      if (decoded) {
        const now = Math.floor(Date.now() / 1000);
        const ttl = decoded.exp ? decoded.exp - now : 3600;
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        if (ttl > 0) await redisService.set(`blacklist:${tokenHash}`, 1, ttl);
        await redisService.del(`session:activity:${tokenHash}`);
      }
    }

    auditLog("PROFILE_COMPLETED", { userId, ip: req.ip });
    return resFound(res, {
      message: "Profile completed successfully. Please log in with your new credentials.",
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
  softDeleteUser,
  getUserById,
  getCountsByRole,
  getAllUsers,
  changePassword,
  completeProfile,
};

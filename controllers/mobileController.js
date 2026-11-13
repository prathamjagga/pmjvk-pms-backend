const bcrypt = require("bcryptjs");
const mobileService = require("../services/mobileService");
const jwt = require("jsonwebtoken");
const { findUserByDecryptedField, seedActivityKey } = require("./loginController");
const redisService = require("../utils/redisService");
const db = require("../models");
const {
  resServerError,
  resDocCreated,
  resDocCreatedCustom,
  resDocUpdated,
  resFound,
  resReqError,
  resNotFound,
} = require("../utils/response");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

const getDashboard = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");
    const data = await mobileService.getDashboardData(req,userId,res);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getStateDashboard = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.getStateDashboardData(req,userId,res);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const projectsNotVisitedFor3Months = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.projectsNotVisited(userId);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getFieldOfficerDetails = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.getFieldOfficerDetails(req?.query?.userId);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const exportAssignedProjects = async (req, res) => {
  try {
    const { userId } = req.query;

    console.log("Export userId:", userId);

    if (!userId) {
      return resReqError(
        res,
        "User ID is required"
      );
    }

    await mobileService.exportAssignedProjects(
      userId,
      res
    );
  } catch (error) {
    console.error(
      "Export Assigned Projects Controller Error:",
      error
    );

    if (!res.headersSent) {
      return resServerError(res, error);
    }
  }
};

const getProjectsByStatus = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");
    const protocol = req.protocol;
    const host = req.get("host");

    const data = await mobileService.getProjectsByStatus(userId, req.query, protocol, host);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    // Handling the specific error thrown by service
    if (error.message === "Status is required") {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getStateProjectsByStatus = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const protocol = req.protocol;
    const host = req.get("host");

    const data = await mobileService.getStateProjectsByStatus(userId, req.query, protocol, host);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    // Handling the specific error thrown by service
    if (error.message === "Status is required") {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};





const getAllAssignedProjects = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const protocol = req.protocol;
    const host = req.get("host");

    const data = await mobileService.getAllAssignedProjects(userId, req.query, protocol, host);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getProjectsNotVisitedFor3Months = async (req, res) => {
  try {
    const userId = req?.user?.userId;

    if (!userId) {
      return resReqError(res, "User not authenticated");
    }

    const protocol = req.protocol;
    const host = req.get("host");

    const data = await mobileService.getProjectsNotVisitedFor3Months(
      userId,
      protocol,
      host
    );

    return resFound(res, data);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};


const uploadMilestoneFiles = async (req, res) => {
  try {
    const files = req.files;

    // Service handles the logic, controller handles response
    const savedAttachments = await mobileService.uploadMilestoneFiles(files, req);

    return resDocCreated(res, {
      message: "Files uploaded successfully",
      totalFiles: savedAttachments.length,
      data: savedAttachments
    });
  } catch (error) {
  console.error(error);
  const badRequest = ["User is required", "projectId is required", "No files uploaded"];
  if (badRequest.includes(error.message)) {
    return res.status(400).json({ message: error.message });
  }
  return resServerError(res, "Server Error");
}
};

const uploadMilestoneFiles1 = async (req, res) => {
  try {
    const files = req.files;

    // Service handles the logic, controller handles response
    const savedAttachments = await mobileService.uploadMilestoneFiles1(files, req);

    return resDocCreated(res, {
      message: "Files uploaded successfully",
      totalFiles: savedAttachments.length,
      data: savedAttachments
    });
  } catch (error) {
  console.error(error);
  const badRequest = ["User is required", "projectId is required", "No files uploaded"];
  if (badRequest.includes(error.message)) {
    return res.status(400).json({ message: error.message });
  }
  return resServerError(res, "Server Error");
}
};

const updateLatLng = async (req, res) => {
  try {
    const result = await mobileService.updateProposalLatLng(req.body, res);

    if (result?.success) {
      return resDocCreated(res, "Lat Lng updated successfully");
    }
    // if no success, service already sent the error response
  } catch (error) {
    console.error(error);
    return resServerError(res, "Server Error");
  }
};

const updateFunctionality = async (req, res) => {
  try {
    const files = req.files;
    const result = await mobileService.updateFunctionality(req,files, res);

    if (result?.success) {
      return resDocCreated(res, "Functionality Updated Successfully");
    }
    // if no success, service already sent the error response
  } catch (error) {
    console.error(error);
    return resServerError(res, "Server Error");
  }
};

const saveUnitQuestionnaire = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.saveUnitQuestionnaire(
      req.params.unitId,
      req.body
    );
    return resDocUpdated(res, data);
  } catch (error) {
    console.error(error);
    if (error.message === "Unit not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getUnitQuestionnaire = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.getUnitQuestionnaire(req.params.unitId);
    return resFound(res, data);
  } catch (error) {
    console.error(error);
    if (error.message === "Unit not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const exportUnitQuestionnaire = async (req, res) => {
  try {
    const { buffer, fileName, contentType } =
      await mobileService.exportUnitQuestionnaireExcel(req.params.unitId);

    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`
    );
    return res.send(buffer);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      if (
        error.message === "Questionnaire not submitted or questionnaire is empty"
      ) {
        return res.status(404).json({
          error: error.message,
          statusCode: 404,
          statusMessage: "Questionnaire not submitted or questionnaire is empty",
        });
      }
      if (error.message === "Unit not found") {
        return resNotFound(res, error.message);
      }
      if (
        error.message === "Project sub type not found" ||
        error.message.startsWith("No questionnaire mapped") ||
        error.message.startsWith("Questionnaire not found")
      ) {
        return resReqError(res, error.message);
      }
      return resServerError(res, error);
    }
  }
};

// Max failed PIN attempts before phone-level lockout
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCKOUT_SEC = 30 * 60;

const verifyPin = async (req, res) => {
  try {
    const { phoneNumber, pin, fcmToken} = req.body;
    if (!phoneNumber || !pin) return resReqError(res, "Phone number and PIN are required");

    const lockKey = `pin:lock:${phoneNumber}`;
    const attKey = `pin:att:${phoneNumber}`;
    if (await redisService.get(lockKey)) {
      return res.status(429).json({
        statusCode: "429",
        statusMessage: "Account temporarily locked due to too many failed attempts. Please try again after 30 minutes.",
        error: "Account locked",
      });
    }

    const user = await findUserByDecryptedField("phoneNumber", String(phoneNumber));
    const pinMatches =
      !!user?.pinHash && (await bcrypt.compare(String(pin), user.pinHash));

    if (!pinMatches) {
      const attempts = await redisService.incrWithExpiry(attKey, PIN_LOCKOUT_SEC);
      if (attempts !== null && attempts >= PIN_MAX_ATTEMPTS) {
        await redisService.set(lockKey, 1, PIN_LOCKOUT_SEC);
        return resReqError(res, "Too many failed attempts. Account locked for 30 minutes.");
      }
      return resReqError(res, "Invalid phone number or PIN");
    }

    await redisService.del(attKey);
    const userData = await sanitizeUserForResponse(user);
    const token = jwt.sign(
          { userId: user.Id, phoneNumber, tokenVersion: user.tokenVersion ?? 1, jti: crypto.randomUUID() },
          process.env.JWT_SECRET,
          { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
        );
    await seedActivityKey(token);
    return resFound(res, { message: "PIN verified successfully",token, user: userData });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const sanitizeUserForResponse = async (userOrJson) => {
  const userData = userOrJson?.toJSON ? userOrJson.toJSON() : { ...userOrJson };
  delete userData.passwordHash;

  for (const field of ["username", "email", "phoneNumber"]) {
    if (userData[field] && typeof userData[field] === "string" && userData[field].startsWith("eyJ")) {
      try {
        userData[field] = await decryptStringWithPrivateKey(
          userData[field],
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch {
        delete userData[field];
      }
    }
  }
  return userData;
};

// Sets a user's mobile PIN for the first time (called when /login returns isPin: "no").
const createPin = async (req, res) => {
  try {
    const { phoneNumber, pin} = req.body;
    if (!phoneNumber || !pin) return resReqError(res, "Phone number and PIN are required");
    if (!/^\d{4,6}$/.test(String(pin))) return resReqError(res, "PIN must be 4 to 6 digits");
    const user = await findUserByDecryptedField("phoneNumber", String(phoneNumber));
    if (!user || user.isActive === false) return resNotFound(res, "User not found");
    // Without OTP this endpoint must never overwrite an existing PIN
    if (user.pinHash) return resReqError(res, "PIN already exists for this user");

    user.pinHash = await bcrypt.hash(String(pin), 10);
    await user.save();

    return resDocCreatedCustom(res, "PIN created successfully", { userId: user.Id });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Clears a user's mobile PIN so they can set a new one via /createPin.
const resetPin = async (req, res) => {
  try {
    const { id } = req.body;
    if (!id) return resReqError(res, "User id is required");

    const user = await db.users.findByPk(id);
    if (!user) return resNotFound(res, "User not found");

    user.pinHash = "";
    await user.save();

    return resDocUpdated(res, { message: "PIN reset successfully", userId: user.Id });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = { createPin, verifyPin, resetPin, getDashboard, getStateDashboard,getProjectsByStatus,getStateProjectsByStatus,getFieldOfficerDetails, getAllAssignedProjects, uploadMilestoneFiles,uploadMilestoneFiles1,updateLatLng,projectsNotVisitedFor3Months,exportAssignedProjects,updateFunctionality, saveUnitQuestionnaire, getUnitQuestionnaire, exportUnitQuestionnaire };

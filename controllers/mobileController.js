const mobileService = require("../services/mobileService");
const {
  resServerError,
  resDocCreated,
  resFound,
  resReqError,
} = require("../utils/response");

const getDashboard = async (req, res) => {
  try {
    const userId = req?.user?.userId;
    if (!userId) return resReqError(res, "User not authenticated");

    const data = await mobileService.getDashboardData(userId);
    return resFound(res, data);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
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



const uploadMilestoneFiles = async (req, res) => {
  try {
    const files = req.files;
    console.log("files------------", files)

    // Service handles the logic, controller handles response
    const savedAttachments = await mobileService.uploadMilestoneFiles(files, req.body);

    return resDocCreated(res, {
      message: "Files uploaded successfully",
      totalFiles: savedAttachments.length,
      data: savedAttachments
    });
  } catch (error) {
    console.error(error);
    if (error.message === "projectId and milestoneId are required" || error.message === "No files uploaded") {
      return res.status(400).json({ message: error.message });
    }
    return resServerError(res, "Server Error")
  }
};

module.exports = { getDashboard, getProjectsByStatus, getAllAssignedProjects, uploadMilestoneFiles };

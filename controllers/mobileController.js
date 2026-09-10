const mobileService = require("../services/mobileService");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resReqError,
  resNotFound,
} = require("../utils/response");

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

module.exports = { getDashboard, getStateDashboard,getProjectsByStatus,getStateProjectsByStatus,getFieldOfficerDetails, getAllAssignedProjects, uploadMilestoneFiles,uploadMilestoneFiles1,updateLatLng,projectsNotVisitedFor3Months,exportAssignedProjects,updateFunctionality, saveUnitQuestionnaire, getUnitQuestionnaire, exportUnitQuestionnaire };

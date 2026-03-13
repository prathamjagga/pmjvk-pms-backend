const projectService = require("../services/projectService");
const db = require("../models");

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resReqError,
} = require("../utils/response");

const getAllProjects = async (req, res) => {
  try {
    const include = req.query.include;
    const result = await projectService.getAllProjects(include);
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProject = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }

    const result = await projectService.getProjectById(id);

    if (!result) {
      return resNotFound(res, "Project not found");
    }

    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const createProject = async (req, res) => {
  try {
    const userId = req?.user?.id ?? 1;
    const src = req.validatedBody || req.body || {};
    const { createdAt, updatedAt, createdBy, updatedBy, ...rest } = src;
    const body = { ...rest, createdBy: userId, updatedBy: userId };
    const createdProject = await projectService.createProject(body);
    return resDocCreated(res, createdProject);
  } catch (error) {
    return resServerError(res, error);
  }
};

const updateProject = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }

    const userId = req?.user?.id ?? 1;
    const src = req.validatedBody || req.body || {};
    const { createdAt, updatedAt, createdBy, updatedBy, ...rest } = src;
    const body = { ...rest, updatedBy: userId };
    const updatedProject = await projectService.updateProject(id, body);

    if (!updatedProject) {
      return resNotFound(res, "Project not found");
    }

    return resDocUpdated(res, updatedProject);
  } catch (error) {
    if (error.message === "Project not found") {
      return resNotFound(res, "Project not found");
    }
    return resServerError(res, error);
  }
};

const getProjectList = async (req, res) => {
  try {
    const projects = await projectService.getProjectList();
    return resFound(res, projects);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectFinancialInfo = async (req, res) => {
  try {
    const { project_id } = req.query;
    if (!project_id) {
      return resReqError(res, "Project ID is required in query params");
    }

    const project = await db.projects.findByPk(project_id, {
      include: [
        { model: db.projectFinancialDetails, as: 'financialDetails' },
        { model: db.sharingRatios, as: 'sharingRatio' }
      ]
    });

    if (!project) {
      return resNotFound(res, "Project not found");
    }

    const finDetails = project.financialDetails || {};

    const stateShare = finDetails.stateSupport || 0;
    const centralShare = finDetails.centralSupport || 0;
    const totalCost = finDetails.totalProjectCost || 0;

    // Remaining Fund = central share released - (Total uc received + total billed amount)
    const totalUcReceived = finDetails.total_uc_received || 0;
    const totalBilledAmount = finDetails.total_billed_amount || 0;
    const centralShareReleased = finDetails.total_central_release || 0;

    // Naya logic (jaise pehle minus wali cheez hatadi, theek ussi tarah math badli)
    const remainingFund = centralShareReleased - (totalUcReceived + totalBilledAmount);

    // Utilization Percentage based on central_uc (total_uc_received) vs centralShareReleased
    const utilizationPercentage = centralShareReleased > 0 ? (totalUcReceived / centralShareReleased) * 100 : 0;

    const data = {
      stateShare,
      centralShare,
      utilizationPercentage,
      totalCost,
      remainingFund
    };

    return resFound(res, data);

  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = { getAllProjects, getProject, createProject, updateProject, getProjectList, getProjectFinancialInfo };

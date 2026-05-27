const projectService = require("../services/projectService");
const db = require("../models");

const {
  resServerError,
  resDocCreated,
  resFound,
  resNotFound,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const resolveActorId = (req) => req?.user?.userId || req?.user?.id || null;

const initProject = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const project = await projectService.initProject(userId);
    return resDocCreated(res, { Id: project.Id });
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjects = async (req, res) => {
  try {
    const { include, page = 1, limit = 50 } = req.query;
    const result = await projectService.getAllProjects(include, page, limit);
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectList = async (req, res) => {
  try {
    const {
      search = "",
      page = 1,
      limit = 100,
      onlyIncludeEligibleAmtProjects = "false",
      stateName,
      stateId,
    } = req.query;

    const projects = await projectService.getProjectList(
      search,
      page,
      limit,
      onlyIncludeEligibleAmtProjects,
      stateName,
      stateId
    );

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
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.sharingRatios, as: "sharingRatio" },
        {
          model: db.districts,
          as: "district",
          include: [{ model: db.states, as: "state" }],
        },
        { model: db.financialYears, as: "approvalFinancialYear" },
        {
          model: db.projectUnitDetails,
          as: "unitDetails",
          include: [{ model: db.blocks, as: "block" }],
        },
        { model: db.blocks, as: "block" },
      ],
    });

    if (!project) {
      return resNotFound(res, "Project not found");
    }

    const finDetails = project.financialDetails || {};
    const stateShare = finDetails.stateSupport || 0;
    const centralShare = finDetails.centralSupport || 0;
    const totalCost = finDetails.totalProjectCost || 0;

    const totalCentralUcReceived = finDetails.totalCentralUcReceived || 0;
    const totalBilledAmount = finDetails.total_billed_amount || 0;
    const totalStateUcReceived = finDetails.totalStateUcReceived || 0;

    const centralRemainingFund =
      centralShare - totalCentralUcReceived - totalBilledAmount;
    const stateRemainingFund =
      stateShare - totalStateUcReceived - totalBilledAmount;

    const centralUtilizationPercentage =
      centralShare > 0
        ? Math.min(100, (totalCentralUcReceived / centralShare) * 100)
        : 0;
    const stateUtilizationPercentage =
      stateShare > 0
        ? Math.min(100, (totalStateUcReceived / stateShare) * 100)
        : 0;

    const stateName = project.district?.state?.name || null;
    const districtName = project.district?.name || null;
    const yearOfApproval = project.approvalFinancialYear?.value || null;
    const blockName =
      project.block?.name || project.unitDetails?.[0]?.block?.name || null;

    let sharingRatioStr = null;
    if (project.sharingRatio) {
      sharingRatioStr = `${project.sharingRatio.central_share}:${project.sharingRatio.state_share}`;
    } else if (project.stateId) {
      const stateSR = await db.sharingRatios.findOne({
        where: { state_id: project.stateId },
      });
      if (stateSR) {
        sharingRatioStr = `${stateSR.central_share}:${stateSR.state_share}`;
      }
    }

    return resFound(res, {
      stateShare,
      centralShare,
      totalCost,
      centralRemainingFund,
      centralUtilizationPercentage,
      stateRemainingFund,
      stateUtilizationPercentage,
      totalCentralUcReceived,
      totalStateUcReceived,
      stateName,
      districtName,
      yearOfApproval,
      blockName,
      sharingRatio: sharingRatioStr,
    });
  } catch (error) {
    return resServerError(res, error);
  }
};

const getIncompleteProjectsByState = async (req, res) => {
  try {
    const { stateId } = req.query;
    if (!stateId) {
      return resReqError(res, "stateId is required in query params");
    }

    const projects = await projectService.getIncompleteProjectsByStateId(stateId);
    return resFound(res, projects);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectMilestones = async (req, res) => {
  try {
    const { projectId } = req.query;
    if (!projectId) {
      return resReqError(res, "projectId is required in query params");
    }

    const milestones = await db.projectMilestones.findAll({
      where: { projectId },
      include: [
        {
          model: db.attachments,
          as: "attachments",
          required: false,
          where: { entityType: "PROJECT_MILESTONE" },
        },
      ],
      order: [
        ["milestoneTargetDate", "ASC"],
        ["createdAt", "ASC"],
      ],
    });

    return resFound(res, milestones);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getMilestoneList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      projectId,
      status,
      stateId,
      districtId,
    } = req.query;

    const result = await projectService.getMilestoneList({
      page,
      limit,
      search,
      projectId,
      status,
      stateId,
      districtId,
    });

    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  initProject,
  getAllProjects,
  getProjectList,
  getProjectFinancialInfo,
  getIncompleteProjectsByState,
  getProjectMilestones,
  getMilestoneList,
};

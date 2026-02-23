const projectService = require("../services/projectService");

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
    const { createdAt, updatedAt, createdBy, updatedBy, ...rest } = req.body || {};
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
    const { createdAt, updatedAt, createdBy, updatedBy, ...rest } = req.body || {};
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

module.exports = { getAllProjects, getProject, createProject, updateProject, getProjectList };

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
    const result = await projectService.getAllProjects();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const createProject = async (req, res) => {
  try {
    const createdProject = await projectService.createProject(req.body);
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

    const updatedProject = await projectService.updateProject(id, req.body);
    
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

module.exports = { getAllProjects, createProject, updateProject };
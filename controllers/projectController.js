const db = require("../models");
const projects = db.projects;

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");


const getAllProjects = async (req, res) => {
  try {
    const result = await projects.findAll({
      include: [
        {
          model: db.projectMilestones,
          as: "projectMilestones",
        },
      ],
      order: [
        ["createdAt", "DESC"],
        ["updatedAt", "DESC"],
      ],
    });
     return resFound(res, result);  
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = { getAllProjects };

const db = require("../models");
const administrativeSanctions = db.administrativeSanctions;

const {
  resServerError,
  resDocCreated,
  resReqError,
} = require("../utils/response");

const submit = async (req, res) => {
  try {
    const userId = req?.user?.id ?? 1;
    const { sanctionDocumentPdfPath, sanctionDate, sanctionAmount, projectId, createdBy, updatedBy } = req.body;

    if (!projectId) {
      return resReqError(res, "projectId is required");
    }

    const project = await db.projects.findByPk(projectId);
    if (!project) {
      return resReqError(res, "Project not found");
    }

    if (project.isProposal === true) {
      return resReqError(res, "Administrative sanction cannot be created for a proposal project");
    }

    const record = await administrativeSanctions.create({
      sanctionDocumentPdfPath: sanctionDocumentPdfPath || null,
      sanctionDate: sanctionDate || null,
      sanctionAmount: sanctionAmount != null ? Number(sanctionAmount) : null,
      projectId,
      createdBy: userId,
      updatedBy: userId,
    });

    return resDocCreated(res, record);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = { submit };

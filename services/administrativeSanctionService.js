const db = require("../models");
const administrativeSanctions = db.administrativeSanctions;

const submitSanction = async (payload) => {
  const { sanctionDocumentPdfPath, sanctionDate, sanctionAmount, projectId, userId } = payload;

  if (!projectId) {
    const err = new Error("projectId is required");
    err.isValidation = true;
    throw err;
  }

  const project = await db.projects.findByPk(projectId);
  if (!project) {
    const err = new Error("Project not found");
    err.isValidation = true;
    throw err;
  }

  if (project.isProposal === true) {
    const err = new Error("Administrative sanction cannot be created for a proposal project");
    err.isValidation = true;
    throw err;
  }

  const record = await administrativeSanctions.create({
    sanctionDocumentPdfPath: sanctionDocumentPdfPath || null,
    sanctionDate: sanctionDate || null,
    sanctionAmount: sanctionAmount != null ? Number(sanctionAmount) : null,
    projectId,
    createdBy: userId,
    updatedBy: userId,
  });

  return record;
};

module.exports = {
  submitSanction,
};

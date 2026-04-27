const contractorService = require("../services/contractorService");
const notificationService = require("../services/notificationService");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resReqError,
  resReqProcessed,
} = require("../utils/response");

const createContractor = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { name, accountNumber, ifscCode, bankName, panNumber } = req.body;
    if (!name || !accountNumber || !ifscCode) {
      return resReqError(res, "name, accountNumber and ifscCode are required");
    }
    const contractor = await contractorService.createContractor({ name, accountNumber, ifscCode, bankName, panNumber });
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Contractor Created",
        message: `Contractor "${contractor?.name || name}" was created.`,
        type: "CONTRACTOR_CREATED",
        entityType: "CONTRACTOR",
        entityId: contractor?.Id,
        meta: { name: contractor?.name || name || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create contractor notifications:", notificationError);
    }
    return resDocCreated(res, contractor);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllContractors = async (req, res) => {
  try {
    const { page, limit, search } = req.query;
    const result = await contractorService.getAllContractors({ page, limit, search });
    return resFound(res, result);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getContractorById = async (req, res) => {
  try {
    const contractor = await contractorService.getContractorById(req.params.id);
    return resFound(res, contractor);
  } catch (error) {
    console.error(error);
    if (error.message === "Contractor not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const updateContractor = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const contractor = await contractorService.updateContractor(req.params.id, req.body);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Contractor Updated",
        message: `Contractor "${contractor?.name || req.params.id}" was updated.`,
        type: "CONTRACTOR_UPDATED",
        entityType: "CONTRACTOR",
        entityId: req.params.id,
        meta: { name: contractor?.name || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create contractor update notifications:", notificationError);
    }
    return resDocUpdated(res, contractor);
  } catch (error) {
    console.error(error);
    if (error.message === "Contractor not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const deleteContractor = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { id } = req.query;
    if (!id) return resReqError(res, "Contractor ID is required in query parameters");
    const result = await contractorService.deleteContractor(id);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Contractor Deleted",
        message: `Contractor ${id} was deleted.`,
        type: "CONTRACTOR_DELETED",
        entityType: "CONTRACTOR",
        entityId: id,
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create contractor delete notifications:", notificationError);
    }
    return resReqProcessed(res, "Contractor deleted successfully", result);
  } catch (error) {
    console.error(error);
    if (error.message === "Contractor not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

module.exports = { createContractor, getAllContractors, getContractorById, updateContractor, deleteContractor };

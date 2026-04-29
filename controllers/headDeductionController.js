const headDeductionService = require("../services/headDeductionService");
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

const createHeadDeduction = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { name, type, rate, category } = req.body;
    if (!name || !type) {
      return resReqError(res, "name and type are required. type must be PERCENTAGE or FIXED");
    }
    if (type === "PERCENTAGE" && (rate === undefined || rate === null)) {
      return resReqError(res, "rate is required when type is PERCENTAGE");
    }
    const hd = await headDeductionService.createHeadDeduction({ name, type, rate: rate || null, category });
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Head Deduction Created",
        message: `Head deduction "${hd?.name || name}" was created.`,
        type: "HEAD_DEDUCTION_CREATED",
        entityType: "HEAD_DEDUCTION",
        entityId: hd?.Id,
        meta: { name: hd?.name || name || null, type: hd?.type || type || null, category: hd?.category || category || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create head deduction notifications:", notificationError);
    }
    return resDocCreated(res, hd);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllHeadDeductions = async (req, res) => {
  try {
    const { page, limit, search } = req.query;
    const result = await headDeductionService.getAllHeadDeductions({ page, limit, search });
    return resFound(res, result);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getHeadDeductionById = async (req, res) => {
  try {
    const hd = await headDeductionService.getHeadDeductionById(req.params.id);
    return resFound(res, hd);
  } catch (error) {
    console.error(error);
    if (error.message === "Head Deduction not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const updateHeadDeduction = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const hd = await headDeductionService.updateHeadDeduction(req.params.id, req.body);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Head Deduction Updated",
        message: `Head deduction "${hd?.name || req.params.id}" was updated.`,
        type: "HEAD_DEDUCTION_UPDATED",
        entityType: "HEAD_DEDUCTION",
        entityId: req.params.id,
        meta: { name: hd?.name || null, type: hd?.type || null, category: hd?.category || null },
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create head deduction update notifications:", notificationError);
    }
    return resDocUpdated(res, hd);
  } catch (error) {
    console.error(error);
    if (error.message === "Head Deduction not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const deleteHeadDeduction = async (req, res) => {
  try {
    const actorId = req?.user?.userId || req?.user?.id || null;
    const { id } = req.query;
    if (!id) return resReqError(res, "Head Deduction ID is required in query parameters");
    const result = await headDeductionService.deleteHeadDeduction(id);
    try {
      await notificationService.notifyUsers({
        userIds: [actorId],
        title: "Head Deduction Deleted",
        message: `Head deduction ${id} was deleted.`,
        type: "HEAD_DEDUCTION_DELETED",
        entityType: "HEAD_DEDUCTION",
        entityId: id,
        createdBy: actorId,
        updatedBy: actorId,
      });
    } catch (notificationError) {
      console.error("Failed to create head deduction delete notifications:", notificationError);
    }
    return resReqProcessed(res, "Head Deduction deleted successfully", result);
  } catch (error) {
    console.error(error);
    if (error.message === "Head Deduction not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

module.exports = { createHeadDeduction, getAllHeadDeductions, getHeadDeductionById, updateHeadDeduction, deleteHeadDeduction };

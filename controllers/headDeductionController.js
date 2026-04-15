const headDeductionService = require("../services/headDeductionService");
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
    const { name, type, rate } = req.body;
    if (!name || !type) {
      return resReqError(res, "name and type are required. type must be PERCENTAGE or FIXED");
    }
    if (type === "PERCENTAGE" && (rate === undefined || rate === null)) {
      return resReqError(res, "rate is required when type is PERCENTAGE");
    }
    const hd = await headDeductionService.createHeadDeduction({ name, type, rate: rate || null });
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
    const hd = await headDeductionService.updateHeadDeduction(req.params.id, req.body);
    return resDocUpdated(res, hd);
  } catch (error) {
    console.error(error);
    if (error.message === "Head Deduction not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const deleteHeadDeduction = async (req, res) => {
  try {
    const { id } = req.query;
    if (!id) return resReqError(res, "Head Deduction ID is required in query parameters");
    const result = await headDeductionService.deleteHeadDeduction(id);
    return resReqProcessed(res, "Head Deduction deleted successfully", result);
  } catch (error) {
    console.error(error);
    if (error.message === "Head Deduction not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

module.exports = { createHeadDeduction, getAllHeadDeductions, getHeadDeductionById, updateHeadDeduction, deleteHeadDeduction };

const contractorService = require("../services/contractorService");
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
    const { name, accountNumber, ifscCode, bankName, panNumber } = req.body;
    if (!name || !accountNumber || !ifscCode) {
      return resReqError(res, "name, accountNumber and ifscCode are required");
    }
    const contractor = await contractorService.createContractor({ name, accountNumber, ifscCode, bankName, panNumber });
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
    const contractor = await contractorService.updateContractor(req.params.id, req.body);
    return resDocUpdated(res, contractor);
  } catch (error) {
    console.error(error);
    if (error.message === "Contractor not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const deleteContractor = async (req, res) => {
  try {
    const { id } = req.query;
    if (!id) return resReqError(res, "Contractor ID is required in query parameters");
    const result = await contractorService.deleteContractor(id);
    return resReqProcessed(res, "Contractor deleted successfully", result);
  } catch (error) {
    console.error(error);
    if (error.message === "Contractor not found") return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

module.exports = { createContractor, getAllContractors, getContractorById, updateContractor, deleteContractor };

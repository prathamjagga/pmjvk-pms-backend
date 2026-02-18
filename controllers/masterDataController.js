const masterDataService = require("../services/masterDataService");

const {
  resServerError,
  resFound,
} = require("../utils/response");

const getAllSectors = async (req, res) => {
  try {
    const result = await masterDataService.getAllSectors();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjectSchemes = async (req, res) => {
  try {
    const result = await masterDataService.getAllProjectSchemes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllProjectTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllProjectTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllPromoterTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllPromoterTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllTenderTypes = async (req, res) => {
  try {
    const result = await masterDataService.getAllTenderTypes();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getAllTenderStatuses = async (req, res) => {
  try {
    const result = await masterDataService.getAllTenderStatuses();
    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getAllSectors,
  getAllProjectSchemes,
  getAllProjectTypes,
  getAllPromoterTypes,
  getAllTenderTypes,
  getAllTenderStatuses,
};

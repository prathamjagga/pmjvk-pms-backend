const db = require("../models");

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
} = require("../utils/response");

const getAllSectors = async (req, res) => {
  try {
    const result = await db.sectors.findAll({
      order: [
        ["createdAt", "DESC"],
        ["updatedAt", "DESC"],
      ],
    });
     return resFound(res, result);  
  } catch (error) {
    return { res, error };
  }
};

const getAllProjectSchemes = async (req, res) => {
  try {
    const result = await db.projectSchemes.findAll({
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

const getAllProjectTypes = async (req, res) => {
  try {
    const result = await db.projectTypes.findAll({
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

const getAllPromoterTypes = async (req, res) => {
  try {
    const result = await db.promoterTypes.findAll({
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

const getAllTenderTypes = async (req, res) => {
  try {
    const result = await db.tenderTypes.findAll({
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

const getAllTenderStatuses = async (req, res) => {
  try {
    const result = await db.tenderStatuses.findAll({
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


module.exports = {
  getAllSectors,
  getAllProjectSchemes,
  getAllProjectTypes,
  getAllPromoterTypes,
  getAllTenderTypes,
  getAllTenderStatuses,
};

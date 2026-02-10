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


module.exports = {getAllSectors};

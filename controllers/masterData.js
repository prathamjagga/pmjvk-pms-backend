const db = require("../models");
const amcMasters = db.agencyMasters;

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
} = require("../utils/response");

const getAllAgencyList = async (req, res) => {
  try {
    const result = await amcMasters.findAll({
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


module.exports = {getAllAgencyList};

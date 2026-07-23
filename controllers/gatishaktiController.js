"use strict";

const gatishaktiService = require("../services/gatishaktiService");
const { resNotFound, resServerError, resReqError } = require("../utils/response");

const getUnitData = async (req, res) => {
  try {
    const unitCode = req.params.unitCode;
    if (!unitCode) {
      return resReqError(res, "unitCode is required");
    }

    const data = await gatishaktiService.getUnitDataByUnitCode(unitCode);
    if (!data) {
      return resNotFound(res, "Unit not found");
    }

    return res.status(200).json(data);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getUnitData,
};

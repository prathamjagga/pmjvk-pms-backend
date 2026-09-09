"use strict";

const gatishaktiService = require("../services/gatishaktiService");
const {
  resNotFound,
  resServerError,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const getRequestBaseUrl = (req) => `${req.protocol}://${req.get("host")}`;

const getUnitData = async (req, res) => {
  try {
    const unitCode = req.params.unitCode;
    if (!unitCode) {
      return resReqError(res, "unitCode is required");
    }

    const result = await gatishaktiService.getUnitDataByUnitCode(unitCode, {
      baseUrl: getRequestBaseUrl(req),
    });
    if (result?.error === "INELIGIBLE") {
      return resNotFound(res, "unit is either non infra or non pmjvk");
    }
    if (!result?.data) {
      return resNotFound(res, "Unit not found");
    }

    return res.status(200).json(result.data);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getUnitList = async (req, res) => {
  try {
    const result = await gatishaktiService.getUnitList({
      page: req.query.page,
      size: req.query.size ?? req.query.limit,
      baseUrl: getRequestBaseUrl(req),
    });
    return resPaginationDoc(res, result.data, result.paginate);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getUnitData,
  getUnitList,
};

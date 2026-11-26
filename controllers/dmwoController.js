"use strict";

const dmwoService = require("../services/dmwoService");
const {
  resServerError,
  resFound,
  resDocUpdated,
  resReqError,
  resNotFound,
} = require("../utils/response");

const getResponse = async (req, res) => {
  try {
    const response = await dmwoService.getDmwoResponseByUnitId(req.query.unitId);
    return resFound(res, response);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const saveResponse = async (req, res) => {
  try {
    const response = await dmwoService.saveDmwoResponse({
      unitId: req.query.unitId,
      payload: req.body,
      submit: req.query.submit,
    });
    return resDocUpdated(res, response);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message, error.errors || error.message);
    }
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

module.exports = {
  getResponse,
  saveResponse,
};

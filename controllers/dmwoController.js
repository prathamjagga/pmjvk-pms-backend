"use strict";

const dmwoService = require("../services/dmwoService");
const userService = require("../services/userService");
const {
  resPaginationDoc,
  resServerError,
  resFound,
  resDocUpdated,
  resReqError,
  resNotFound,
} = require("../utils/response");

const isTrueFlag = (value) =>
  value === true || String(value).toLowerCase() === "true";

const listUnits = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = "", assigned, unassigned } = req.query;
    if (isTrueFlag(assigned) || isTrueFlag(unassigned)) {
      return resReqError(res, "assigned and unassigned are not supported");
    }
    const result = await dmwoService.listDmwoUnits({ page, limit, search });
    const username = await userService.getUsernameById(req.user && req.user.userId);
    return resPaginationDoc(res, result.data, result.pagination, { username });
  } catch (error) {
    return resServerError(res, error);
  }
};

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
  listUnits,
  getResponse,
  saveResponse,
};

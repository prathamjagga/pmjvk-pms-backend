"use strict";

const qprService = require("../services/qprService");
const {
  resDocUpdated,
  resFound,
  resNotFound,
  resPaginationDoc,
  resReqError,
  resServerError,
} = require("../utils/response");

const handleError = (res, error) => {
  if (error.statusCode === 400) return resReqError(res, error.message);
  if (error.statusCode === 401) {
    return res.status(401).json({
      statusCode: "401",
      statusMessage: error.message,
      error: error.message,
    });
  }
  if (error.statusCode === 404) return resNotFound(res, error.message);
  if (error.statusCode === 409) {
    return res.status(409).json({
      statusCode: "409",
      statusMessage: error.message,
      error: error.message,
    });
  }
  return resServerError(res, error);
};

const listUnits = async (req, res) => {
  try {
    const result = await qprService.listQprUnits(req.query);
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return handleError(res, error);
  }
};

const listProjects = async (req, res) => {
  try {
    const result = await qprService.listQprProjects(req.query);
    if (!result.pagination) {
      return res.status(200).json({
        statusCode: "200",
        statusMessage: "Document Found",
        data: result.data,
        meta: { summary: result.summary },
      });
    }
    return resPaginationDoc(
      res,
      result.data,
      result.pagination,
      { summary: result.summary }
    );
  } catch (error) {
    return handleError(res, error);
  }
};

const getUnitHistory = async (req, res) => {
  try {
    const history = await qprService.getQprUnitHistory(req.params.unitId);
    return resFound(res, history);
  } catch (error) {
    return handleError(res, error);
  }
};

const updatePhysicalStatus = async (req, res) => {
  try {
    const result = await qprService.updateQprPhysicalStatus({
      unitId: req.params.unitId,
      status: req.body?.status,
      userId: req.user?.userId,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    return handleError(res, error);
  }
};

const updatePhysicalStatuses = async (req, res) => {
  try {
    const result = await qprService.updateQprPhysicalStatuses({
      unitIds: req.body?.unitIds,
      status: req.body?.status,
      userId: req.user?.userId,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    return handleError(res, error);
  }
};

const updateNonInfraProgress = async (req, res) => {
  try {
    const result = await qprService.updateQprNonInfraProgress({
      projectId: req.params.projectId,
      progress: req.body,
      userId: req.user?.userId,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    return handleError(res, error);
  }
};

module.exports = {
  listProjects,
  listUnits,
  getUnitHistory,
  updatePhysicalStatus,
  updatePhysicalStatuses,
  updateNonInfraProgress,
};

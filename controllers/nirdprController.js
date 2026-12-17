"use strict";

const nirdprService = require("../services/nirdprService");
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
    const assignedOnly = isTrueFlag(assigned);
    const unassignedOnly = isTrueFlag(unassigned);
    if (assignedOnly && unassignedOnly) {
      return resReqError(res, "assigned and unassigned cannot both be true");
    }
    const assignedUserId = assignedOnly ? req.user && req.user.userId : undefined;
    if (assignedOnly && !assignedUserId) {
      return resReqError(res, "Authenticated user is required");
    }
    const result = await nirdprService.listNirdprUnits({
      page,
      limit,
      search,
      assignedUserId,
      unassignedOnly,
    });
    const username = await userService.getUsernameById(req.user && req.user.userId);
    return resPaginationDoc(res, result.data, result.pagination, { username });
  } catch (error) {
    return resServerError(res, error);
  }
};

const listAssignedUnits = async (req, res) => {
  try {
    const assignedUserId = req.user && req.user.userId;
    if (!assignedUserId) return resReqError(res, "Authenticated user is required");
    const { page = 1, limit = 20, search = "" } = req.query;
    const result = await nirdprService.listNirdprUnits({
      page,
      limit,
      search,
      assignedUserId,
    });
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

const listAssignees = async (req, res) => {
  try {
    const assignees = await nirdprService.listNirdprAssignees();
    return resFound(res, assignees);
  } catch (error) {
    return resServerError(res, error);
  }
};

const listAssignments = async (req, res) => {
  try {
    const { userId } = req.query;
    const assignments = await nirdprService.listNirdprAssignments({ userId });
    return resFound(res, assignments);
  } catch (error) {
    return resServerError(res, error);
  }
};

const saveAssignments = async (req, res) => {
  try {
    const result = await nirdprService.saveNirdprAssignments({
      userId: req.body && req.body.userId,
      unitIds: req.body && req.body.unitIds,
      assignedBy: req.user && req.user.userId,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    return resServerError(res, error);
  }
};

const removeAssignments = async (req, res) => {
  try {
    const result = await nirdprService.removeNirdprAssignments({
      unitIds: req.body && req.body.unitIds,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    return resServerError(res, error);
  }
};

const getUnit = async (req, res) => {
  try {
    const unit = await nirdprService.getNirdprUnitById(req.params.Id);
    return resFound(res, unit);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const getStats = async (req, res) => {
  try {
    const stats = await nirdprService.getNirdprStats();
    return resFound(res, stats);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getSummary = async (req, res) => {
  try {
    const actorId = req.user && req.user.userId;
    if (!actorId) return resReqError(res, "Authenticated user is required");
    const { stateId, projectTypeId, search } = req.query;
    const [summary, userDetails] = await Promise.all([
      nirdprService.getNirdprSummary({
        stateId,
        projectTypeId,
        userId: actorId,
        search,
      }),
      nirdprService.getNirdprUserDetails(actorId),
    ]);
    return resFound(res, { ...summary, userDetails });
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    return resServerError(res, error);
  }
};

const getResponse = async (req, res) => {
  try {
    const response = await nirdprService.getNirdprResponseById(req.query.Id);
    return resFound(res, response);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const updateResponse = async (req, res) => {
  try {
    const response = await nirdprService.updateNirdprResponse({
      id: req.query.Id,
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

const patchResponse = async (req, res) => {
  try {
    const response = await nirdprService.updateNirdprResponse({
      id: req.query.Id,
      payload: req.body,
      submit: req.query.submit,
      replace: false,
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
  getStats,
  getSummary,
  listUnits,
  listAssignedUnits,
  listAssignees,
  listAssignments,
  saveAssignments,
  removeAssignments,
  getUnit,
  getResponse,
  updateResponse,
  patchResponse,
};

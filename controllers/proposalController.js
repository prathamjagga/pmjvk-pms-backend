const proposalService = require("../services/proposalService");
const {
  resFound,
  resNotFound,
  resReqError,
  resServerError,
} = require("../utils/response");

const resolveActorId = (req) => req?.user?.userId || req?.user?.id || null;

const list = async (req, res) => {
  try {
    const actorId = resolveActorId(req);
    if (!actorId) {
      return resReqError(res, "User not authenticated");
    }

    const {
      search = "",
      page = 1,
      limit = 10,
      stateId,
      districtId,
      blockId,
      cgoId,
      statusId,
      createdBy,
      createdByRole,
      year,
      yearId,
      sortKey,
      sortOrder,
    } = req.query;

    const result = await proposalService.listProposals({
      actorId,
      search,
      page,
      limit,
      stateId,
      districtId,
      blockId,
      cgoId,
      statusId,
      createdBy,
      createdByRole,
      year,
      yearId,
      sortKey,
      sortOrder,
    });

    return resFound(res, result);
  } catch (error) {
    if (error.message === "User not found") {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const ministryStateCgoSummary = async (req, res) => {
  try {
    const actorId = resolveActorId(req);
    if (!actorId) {
      return resReqError(res, "User not authenticated");
    }

    const {
      search = "",
      page = 1,
      limit = 10,
      sectorId,
      yearId,
      submittedDateFrom,
      submittedDateTo,
    } = req.query;

    const result = await proposalService.getMinistryStateCgoSummary({
      actorId,
      search,
      page,
      limit,
      sectorId,
      yearId,
      submittedDateFrom,
      submittedDateTo,
    });

    return resFound(res, result);
  } catch (error) {
    if (error.message === "User not found") {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getStatuses = async (req, res) => {
  try {
    const actorId = resolveActorId(req);
    if (!actorId) {
      return resReqError(res, "User not authenticated");
    }

    const statuses = await proposalService.getProposalStatuses(actorId);
    return resFound(res, statuses);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  list,
  getStatuses,
  ministryStateCgoSummary,
};

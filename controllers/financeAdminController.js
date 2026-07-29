"use strict";

const financeAdminService = require("../services/financeAdminService");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resNotFound,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const buildPatchPayload = (body, fields) => {
  const payload = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      payload[field] = body[field];
    }
  }
  return payload;
};

const handlePatch = async (req, res, { fields, serviceFn, label }) => {
  try {
    const { id } = req.params;
    if (!id) return resReqError(res, `${label} id is required`);

    const payload = buildPatchPayload(req.body || {}, fields);
    if (Object.keys(payload).length === 0 && !req.file) {
      return resReqError(res, "At least one field or document is required to update");
    }

    const result = await serviceFn({
      id,
      payload,
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    console.error(`${label} patch error:`, error);
    if (error.statusCode === 404 || String(error.message).includes("not found")) {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const handleList = async (req, res, serviceFn, label) => {
  try {
    const { page = 1, size = 10, stateId } = req.query || {};
    const result = await serviceFn({
      page,
      size,
      stateId: stateId || null,
    });
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error(`${label} list error:`, error);
    return resServerError(res, error);
  }
};

// ─── Mother Sanction ───────────────────────────────────────────────

const createMotherSanction = async (req, res) => {
  try {
    const {
      amountAllocated,
      releaseDate,
      stateId,
      sanctionNumber,
      remarks,
      financialYear,
    } = req.body || {};

    if (!stateId || !sanctionNumber || !financialYear) {
      return resReqError(
        res,
        "stateId, sanctionNumber and financialYear are required"
      );
    }

    const result = await financeAdminService.createMotherSanction({
      payload: {
        amountAllocated,
        releaseDate,
        stateId,
        sanctionNumber,
        remarks,
        financialYear,
      },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });

    return resDocCreated(res, result);
  } catch (error) {
    console.error("createMotherSanction error:", error);
    return resServerError(res, error);
  }
};

const updateMotherSanction = (req, res) =>
  handlePatch(req, res, {
    fields: [
      "amountAllocated",
      "releaseDate",
      "stateId",
      "sanctionNumber",
      "remarks",
      "financialYear",
    ],
    serviceFn: financeAdminService.updateMotherSanction,
    label: "Mother sanction",
  });

const listMotherSanctions = (req, res) =>
  handleList(req, res, financeAdminService.listMotherSanctions, "Mother sanction");

// ─── CFI Returns ───────────────────────────────────────────────────

const createCfiReturn = async (req, res) => {
  try {
    const { amount, returnDate, stateId, sanctionNo, remarks, financialYear } =
      req.body || {};
    if (!stateId || !financialYear) {
      return resReqError(res, "stateId and financialYear are required");
    }

    const result = await financeAdminService.createCfiReturn({
      payload: { amount, returnDate, stateId, sanctionNo, remarks, financialYear },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocCreated(res, result);
  } catch (error) {
    console.error("createCfiReturn error:", error);
    return resServerError(res, error);
  }
};

const updateCfiReturn = (req, res) =>
  handlePatch(req, res, {
    fields: [
      "amount",
      "returnDate",
      "stateId",
      "sanctionNo",
      "remarks",
      "financialYear",
    ],
    serviceFn: financeAdminService.updateCfiReturn,
    label: "CFI return",
  });

const listCfiReturns = (req, res) =>
  handleList(req, res, financeAdminService.listCfiReturns, "CFI return");

// ─── CGO Central Release ───────────────────────────────────────────

const createCgoCentralRelease = async (req, res) => {
  try {
    const {
      amount,
      releaseDate,
      stateId,
      cgoType,
      sanctionNo,
      remarks,
      financialYear,
    } = req.body || {};
    if (!stateId || !financialYear) {
      return resReqError(res, "stateId and financialYear are required");
    }

    const result = await financeAdminService.createCgoCentralRelease({
      payload: {
        amount,
        releaseDate,
        stateId,
        cgoType,
        sanctionNo,
        remarks,
        financialYear,
      },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocCreated(res, result);
  } catch (error) {
    console.error("createCgoCentralRelease error:", error);
    return resServerError(res, error);
  }
};

const updateCgoCentralRelease = (req, res) =>
  handlePatch(req, res, {
    fields: [
      "amount",
      "releaseDate",
      "stateId",
      "cgoType",
      "sanctionNo",
      "remarks",
      "financialYear",
    ],
    serviceFn: financeAdminService.updateCgoCentralRelease,
    label: "CGO central release",
  });

const listCgoCentralReleases = (req, res) =>
  handleList(
    req,
    res,
    financeAdminService.listCgoCentralReleases,
    "CGO central release"
  );

// ─── Interest Remit ────────────────────────────────────────────────

const createInterestRemit = async (req, res) => {
  try {
    const {
      amount,
      remittanceDate,
      stateId,
      sanctionNo,
      remarks,
      financialYear,
    } = req.body || {};
    if (!stateId || !financialYear) {
      return resReqError(res, "stateId and financialYear are required");
    }

    const result = await financeAdminService.createInterestRemit({
      payload: {
        amount,
        remittanceDate,
        stateId,
        sanctionNo,
        remarks,
        financialYear,
      },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocCreated(res, result);
  } catch (error) {
    console.error("createInterestRemit error:", error);
    return resServerError(res, error);
  }
};

const updateInterestRemit = (req, res) =>
  handlePatch(req, res, {
    fields: [
      "amount",
      "remittanceDate",
      "stateId",
      "sanctionNo",
      "remarks",
      "financialYear",
    ],
    serviceFn: financeAdminService.updateInterestRemit,
    label: "Interest remit",
  });

const listInterestRemits = (req, res) =>
  handleList(req, res, financeAdminService.listInterestRemits, "Interest remit");

module.exports = {
  createMotherSanction,
  updateMotherSanction,
  listMotherSanctions,
  createCfiReturn,
  updateCfiReturn,
  listCfiReturns,
  createCgoCentralRelease,
  updateCgoCentralRelease,
  listCgoCentralReleases,
  createInterestRemit,
  updateInterestRemit,
  listInterestRemits,
};

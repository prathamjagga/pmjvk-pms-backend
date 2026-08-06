"use strict";

const db = require("../models");
const financeAdminService = require("../services/financeAdminService");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resNotFound,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const getActorStateId = async (actorId) => {
  if (!actorId) return null;
  const user = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId"],
  });
  return user?.stateId || null;
};

const buildPatchPayload = (body, fields) => {
  const payload = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      payload[field] = body[field];
    }
  }
  return payload;
};

const handlePatch = async (req, res, { fields, serviceFn, label, requireOwnState = false }) => {
  try {
    const { id } = req.params;
    if (!id) return resReqError(res, `${label} id is required`);

    const payload = buildPatchPayload(req.body || {}, fields);
    if (Object.keys(payload).length === 0 && !req.file) {
      return resReqError(res, "At least one field or document is required to update");
    }

    let actorStateId = null;
    if (requireOwnState) {
      actorStateId = await getActorStateId(req.user?.userId);
      if (!actorStateId) {
        return resReqError(res, "User state is required");
      }
    }

    const result = await serviceFn({
      id,
      payload,
      file: req.file || null,
      actorId: req.user?.userId || null,
      actorStateId,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    console.error(`${label} patch error:`, error);
    if (error.statusCode === 403 || error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    if (error.statusCode === 404 || String(error.message).includes("not found")) {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const sendExportResponse = (res, result) => {
  res.setHeader("Content-Type", result.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${result.fileName}"`
  );
  return res.send(result.buffer);
};

const isExcelFlag = (value) =>
  value === true || value === "true" || value === "1";

const handleList = async (req, res, serviceFn, label) => {
  try {
    const { page = 1, size = 10, stateId, financialYear, search, excel } =
      req.query || {};
    const result = await serviceFn({
      page,
      size,
      stateId: stateId || null,
      financialYear: financialYear || null,
      search: search || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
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
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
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

const listMotherSanctions = async (req, res) => {
  try {
    const {
      page = 1,
      size = 10,
      stateId,
      financialYear,
      status,
      search,
      excel,
    } = req.query || {};
    const result = await financeAdminService.listMotherSanctions({
      page,
      size,
      stateId: stateId || null,
      financialYear: financialYear || null,
      status: status || null,
      search: search || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error("Mother sanction list error:", error);
    return resServerError(res, error);
  }
};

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
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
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

const actionInterestRemit = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query || {};
    if (!id) return resReqError(res, "Interest remit id is required");

    const result = await financeAdminService.actionInterestRemit({
      id,
      type,
      actorId: req.user?.userId || null,
    });
    return resDocUpdated(res, result);
  } catch (error) {
    console.error("Interest remit action error:", error);
    if (error.statusCode === 403) {
      return res.status(403).json({
        statusCode: "403",
        statusMessage: error.message,
        error: error.message,
      });
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    if (error.statusCode === 404 || String(error.message).includes("not found")) {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const listInterestRemits = (req, res) =>
  handleList(req, res, financeAdminService.listInterestRemits, "Interest remit");

// ─── Interest Deposit To CFI ───────────────────────────────────────

const createInterestDepositToCfi = async (req, res) => {
  try {
    const { amount, date, financialYear, challanNo, remarks } = req.body || {};
    if (!financialYear) {
      return resReqError(res, "financialYear is required");
    }

    const stateId = await getActorStateId(req.user?.userId);
    if (!stateId) {
      return resReqError(res, "User state is required");
    }

    const result = await financeAdminService.createInterestDepositToCfi({
      payload: { amount, date, financialYear, challanNo, remarks, stateId },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocCreated(res, result);
  } catch (error) {
    console.error("createInterestDepositToCfi error:", error);
    return resServerError(res, error);
  }
};

const updateInterestDepositToCfi = (req, res) =>
  handlePatch(req, res, {
    fields: ["amount", "date", "financialYear", "challanNo", "remarks"],
    serviceFn: financeAdminService.updateInterestDepositToCfi,
    label: "Interest deposit to CFI",
    requireOwnState: true,
  });

const listInterestDepositToCfi = async (req, res) => {
  try {
    const { page = 1, size = 10, financialYear, excel } = req.query || {};
    const stateId = await getActorStateId(req.user?.userId);
    if (!stateId) {
      return resReqError(res, "User state is required");
    }

    const result = await financeAdminService.listInterestDepositToCfi({
      page,
      size,
      stateId,
      financialYear: financialYear || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error("Interest deposit to CFI list error:", error);
    return resServerError(res, error);
  }
};

const listAllInterestDepositToCfi = async (req, res) => {
  try {
    const { page = 1, size = 10, stateId, financialYear, excel } = req.query || {};
    const result = await financeAdminService.listInterestDepositToCfi({
      page,
      size,
      stateId: stateId || null,
      financialYear: financialYear || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error("Interest deposit to CFI list-all error:", error);
    return resServerError(res, error);
  }
};

// ─── State Release ─────────────────────────────────────────────────

const createStateRelease = async (req, res) => {
  try {
    const { financialYear, amount, releaseNo, sanctionNo, remarks } =
      req.body || {};
    if (!financialYear) {
      return resReqError(res, "financialYear is required");
    }

    const stateId = await getActorStateId(req.user?.userId);
    if (!stateId) {
      return resReqError(res, "User state is required");
    }

    const result = await financeAdminService.createStateRelease({
      payload: {
        financialYear,
        amount,
        releaseNo,
        sanctionNo,
        remarks,
        stateId,
      },
      file: req.file || null,
      actorId: req.user?.userId || null,
    });
    return resDocCreated(res, result);
  } catch (error) {
    console.error("createStateRelease error:", error);
    return resServerError(res, error);
  }
};

const updateStateRelease = (req, res) =>
  handlePatch(req, res, {
    fields: [
      "financialYear",
      "amount",
      "releaseNo",
      "sanctionNo",
      "remarks",
    ],
    serviceFn: financeAdminService.updateStateRelease,
    label: "State release",
    requireOwnState: true,
  });

const listStateReleases = async (req, res) => {
  try {
    const { page = 1, size = 10, financialYear, excel } = req.query || {};
    const stateId = await getActorStateId(req.user?.userId);
    if (!stateId) {
      return resReqError(res, "User state is required");
    }

    const result = await financeAdminService.listStateReleases({
      page,
      size,
      stateId,
      financialYear: financialYear || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error("State release list error:", error);
    return resServerError(res, error);
  }
};

const listAllStateReleases = async (req, res) => {
  try {
    const { page = 1, size = 10, stateId, financialYear, excel } = req.query || {};
    const result = await financeAdminService.listStateReleases({
      page,
      size,
      stateId: stateId || null,
      financialYear: financialYear || null,
      excel: isExcelFlag(excel),
    });
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    console.error("State release list-all error:", error);
    return resServerError(res, error);
  }
};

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
  actionInterestRemit,
  listInterestRemits,
  createInterestDepositToCfi,
  updateInterestDepositToCfi,
  listInterestDepositToCfi,
  listAllInterestDepositToCfi,
  createStateRelease,
  updateStateRelease,
  listStateReleases,
  listAllStateReleases,
};

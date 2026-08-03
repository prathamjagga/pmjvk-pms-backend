"use strict";

const path = require("path");
const fs = require("fs");
const db = require("../models");
const userService = require("./userService");

const ENTITY_TYPES = {
  motherSanction: "MOTHER_SANCTION",
  cfiReturns: "CFI_RETURNS",
  cgoCentralRelease: "CGO_CENTRAL_RELEASE",
  interestRemit: "INTEREST_REMIT",
  interestDepositToCfi: "INTEREST_DEPOSIT_TO_CFI",
  stateRelease: "STATE_RELEASE",
};

const USER_ATTRIBUTES = ["Id", "name", "firstName", "lastName", "phoneNumber", "email"];

const buildAttachmentPath = (file) => {
  if (!file?.path) return null;
  const marker = `${path.sep}uploads${path.sep}`;
  const idx = file.path.lastIndexOf(marker);
  if (idx === -1) {
    return file.path.replace(/\\/g, "/");
  }
  return `/uploads/${file.path
    .substring(idx + marker.length)
    .replace(/\\/g, "/")}`;
};

const saveDocumentAttachment = async ({
  entityId,
  entityType,
  file,
  actorId,
  transaction,
}) => {
  if (!file) return null;

  return db.attachments.create(
    {
      entityId,
      entityType,
      attachmentType: "document",
      name: file.originalname,
      path: buildAttachmentPath(file),
      createdBy: actorId || null,
      updatedBy: actorId || null,
    },
    { transaction }
  );
};

const replaceDocumentAttachment = async ({
  entityId,
  entityType,
  file,
  actorId,
  transaction,
}) => {
  if (!file) return null;

  const existing = await db.attachments.findAll({
    where: { entityId, entityType },
    transaction,
  });

  for (const att of existing) {
    if (att.path) {
      const absolutePath = path.join(
        __dirname,
        "..",
        att.path.replace(/^\//, "").replace(/\//g, path.sep)
      );
      if (fs.existsSync(absolutePath)) {
        try {
          fs.unlinkSync(absolutePath);
        } catch (err) {
          console.warn("Failed to delete old finance-admin file:", err.message);
        }
      }
    }
    await att.destroy({ transaction });
  }

  return saveDocumentAttachment({
    entityId,
    entityType,
    file,
    actorId,
    transaction,
  });
};

const getAttachmentsMap = async (ids, entityType) => {
  if (!ids.length) return {};

  const rows = await db.attachments.findAll({
    where: {
      entityId: ids,
      entityType,
    },
    order: [["createdAt", "DESC"]],
  });

  return rows.reduce((acc, row) => {
    if (!acc[row.entityId]) acc[row.entityId] = [];
    acc[row.entityId].push(row);
    return acc;
  }, {});
};

const parseOptionalNumber = (value) => {
  if (value == null || value === "") return null;
  const num = Number(value);
  return Number.isNaN(num) ? null : num;
};

const userIncludes = () => [
  {
    model: db.users,
    as: "creator",
    attributes: USER_ATTRIBUTES,
    required: false,
  },
  {
    model: db.users,
    as: "updater",
    attributes: USER_ATTRIBUTES,
    required: false,
  },
];

const decryptCreatorUpdaterFields = async (user) => {
  if (!user) return user;
  return {
    ...user,
    email: await userService.decryptFieldIfEncrypted(user.email),
    phoneNumber: await userService.decryptFieldIfEncrypted(user.phoneNumber),
  };
};

const stateInclude = () => ({
  model: db.states,
  as: "state",
  attributes: ["Id", "name"],
  required: false,
});

const notFoundError = (label) => {
  const err = new Error(`${label} not found`);
  err.statusCode = 404;
  return err;
};

const createWithDocument = async ({
  model,
  entityType,
  data,
  file,
  actorId,
}) => {
  const transaction = await db.sequelize.transaction();
  try {
    const record = await model.create(
      {
        ...data,
        createdBy: actorId || null,
        updatedBy: actorId || null,
      },
      { transaction }
    );

    const attachment = await saveDocumentAttachment({
      entityId: record.Id,
      entityType,
      file,
      actorId,
      transaction,
    });

    await transaction.commit();
    return {
      ...record.toJSON(),
      document: attachment || null,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const forbiddenError = (message) => {
  const err = new Error(message);
  err.statusCode = 403;
  return err;
};

const patchWithDocument = async ({
  model,
  entityType,
  id,
  updates,
  file,
  actorId,
  label,
  actorStateId = null,
}) => {
  const record = await model.findByPk(id);
  if (!record) throw notFoundError(label);

  if (actorStateId) {
    if (!record.stateId || String(record.stateId) !== String(actorStateId)) {
      throw forbiddenError("You can only update records of your own state");
    }
  }

  const transaction = await db.sequelize.transaction();
  try {
    const patchData = { ...updates, updatedBy: actorId || null };

    if (Object.keys(updates).length > 0 || actorId) {
      await record.update(patchData, { transaction });
    }

    let attachment = null;
    if (file) {
      attachment = await replaceDocumentAttachment({
        entityId: record.Id,
        entityType,
        file,
        actorId,
        transaction,
      });
    } else {
      attachment = await db.attachments.findOne({
        where: { entityId: record.Id, entityType },
        order: [["createdAt", "DESC"]],
        transaction,
      });
    }

    await transaction.commit();
    await record.reload();

    return {
      ...record.toJSON(),
      document: attachment || null,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const listWithRelations = async ({
  model,
  entityType,
  page = 1,
  size = 10,
  stateId = null,
  financialYear = null,
  extraIncludes = [],
}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
  const offset = (pageNum - 1) * sizeNum;

  const where = {};
  if (stateId) where.stateId = stateId;
  if (financialYear) where.financialYear = financialYear;

  const { count, rows } = await model.findAndCountAll({
    where,
    include: [stateInclude(), ...userIncludes(), ...extraIncludes],
    order: [["createdAt", "DESC"]],
    limit: sizeNum,
    offset,
    distinct: true,
  });

  const attachmentMap = await getAttachmentsMap(
    rows.map((r) => r.Id),
    entityType
  );

  const data = await Promise.all(
    rows.map(async (row) => {
      const json = row.toJSON();
      const docs = attachmentMap[row.Id] || [];
      return {
        ...json,
        creator: await decryptCreatorUpdaterFields(json.creator),
        updater: await decryptCreatorUpdaterFields(json.updater),
        document: docs[0] || null,
        documents: docs,
      };
    })
  );

  return {
    data,
    pagination: {
      total: count,
      page: pageNum,
      size: sizeNum,
      totalPages: Math.ceil(count / sizeNum) || 0,
    },
  };
};

// ─── Mother Sanction ───────────────────────────────────────────────

const createMotherSanction = async ({ payload, file, actorId }) => {
  const allocated = parseOptionalNumber(payload.amountAllocated);
  return createWithDocument({
    model: db.motherSanction,
    entityType: ENTITY_TYPES.motherSanction,
    data: {
      amountAllocated: allocated,
      releaseDate: payload.releaseDate || null,
      stateId: payload.stateId || null,
      sanctionNumber: payload.sanctionNumber || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });
};

const updateMotherSanction = async ({ id, payload, file, actorId }) => {
  const updates = {};
  if (payload.amountAllocated !== undefined) {
    updates.amountAllocated = parseOptionalNumber(payload.amountAllocated);
  }
  if (payload.releaseDate !== undefined) updates.releaseDate = payload.releaseDate || null;
  if (payload.stateId !== undefined) updates.stateId = payload.stateId || null;
  if (payload.sanctionNumber !== undefined) {
    updates.sanctionNumber = payload.sanctionNumber || null;
  }
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  return patchWithDocument({
    model: db.motherSanction,
    entityType: ENTITY_TYPES.motherSanction,
    id,
    updates,
    file,
    actorId,
    label: "Mother sanction",
  });
};

const listMotherSanctions = async (opts) =>
  listWithRelations({
    model: db.motherSanction,
    entityType: ENTITY_TYPES.motherSanction,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

// ─── CFI Returns ───────────────────────────────────────────────────

const createCfiReturn = async ({ payload, file, actorId }) =>
  createWithDocument({
    model: db.cfiReturns,
    entityType: ENTITY_TYPES.cfiReturns,
    data: {
      amount: parseOptionalNumber(payload.amount),
      returnDate: payload.returnDate || null,
      stateId: payload.stateId || null,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });

const updateCfiReturn = async ({ id, payload, file, actorId }) => {
  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.returnDate !== undefined) updates.returnDate = payload.returnDate || null;
  if (payload.stateId !== undefined) updates.stateId = payload.stateId || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  return patchWithDocument({
    model: db.cfiReturns,
    entityType: ENTITY_TYPES.cfiReturns,
    id,
    updates,
    file,
    actorId,
    label: "CFI return",
  });
};

const listCfiReturns = async (opts) =>
  listWithRelations({
    model: db.cfiReturns,
    entityType: ENTITY_TYPES.cfiReturns,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

// ─── CGO Central Release ───────────────────────────────────────────

const createCgoCentralRelease = async ({ payload, file, actorId }) =>
  createWithDocument({
    model: db.cgoCentralRelease,
    entityType: ENTITY_TYPES.cgoCentralRelease,
    data: {
      amount: parseOptionalNumber(payload.amount),
      releaseDate: payload.releaseDate || null,
      stateId: payload.stateId || null,
      cgoType: payload.cgoType || null,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });

const updateCgoCentralRelease = async ({ id, payload, file, actorId }) => {
  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.releaseDate !== undefined) updates.releaseDate = payload.releaseDate || null;
  if (payload.stateId !== undefined) updates.stateId = payload.stateId || null;
  if (payload.cgoType !== undefined) updates.cgoType = payload.cgoType || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  return patchWithDocument({
    model: db.cgoCentralRelease,
    entityType: ENTITY_TYPES.cgoCentralRelease,
    id,
    updates,
    file,
    actorId,
    label: "CGO central release",
  });
};

const listCgoCentralReleases = async (opts) =>
  listWithRelations({
    model: db.cgoCentralRelease,
    entityType: ENTITY_TYPES.cgoCentralRelease,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

// ─── Interest Remit ────────────────────────────────────────────────

const createInterestRemit = async ({ payload, file, actorId }) =>
  createWithDocument({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    data: {
      amount: parseOptionalNumber(payload.amount),
      remittanceDate: payload.remittanceDate || null,
      stateId: payload.stateId || null,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });

const updateInterestRemit = async ({ id, payload, file, actorId }) => {
  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.remittanceDate !== undefined) {
    updates.remittanceDate = payload.remittanceDate || null;
  }
  if (payload.stateId !== undefined) updates.stateId = payload.stateId || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  return patchWithDocument({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    id,
    updates,
    file,
    actorId,
    label: "Interest remit",
  });
};

const listInterestRemits = async (opts) =>
  listWithRelations({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

// ─── Interest Deposit To CFI ───────────────────────────────────────

const createInterestDepositToCfi = async ({ payload, file, actorId }) =>
  createWithDocument({
    model: db.interestDepositToCfi,
    entityType: ENTITY_TYPES.interestDepositToCfi,
    data: {
      amount: parseOptionalNumber(payload.amount),
      date: payload.date || null,
      financialYear: payload.financialYear || null,
      challanNo: payload.challanNo || null,
      remarks: payload.remarks || null,
      stateId: payload.stateId || null,
    },
    file,
    actorId,
  });

const updateInterestDepositToCfi = async ({
  id,
  payload,
  file,
  actorId,
  actorStateId,
}) => {
  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.date !== undefined) updates.date = payload.date || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }
  if (payload.challanNo !== undefined) updates.challanNo = payload.challanNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;

  return patchWithDocument({
    model: db.interestDepositToCfi,
    entityType: ENTITY_TYPES.interestDepositToCfi,
    id,
    updates,
    file,
    actorId,
    actorStateId,
    label: "Interest deposit to CFI",
  });
};

const listInterestDepositToCfi = async (opts) =>
  listWithRelations({
    model: db.interestDepositToCfi,
    entityType: ENTITY_TYPES.interestDepositToCfi,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

// ─── State Release ─────────────────────────────────────────────────

const createStateRelease = async ({ payload, file, actorId }) =>
  createWithDocument({
    model: db.stateRelease,
    entityType: ENTITY_TYPES.stateRelease,
    data: {
      financialYear: payload.financialYear || null,
      amount: parseOptionalNumber(payload.amount),
      releaseNo: payload.releaseNo || null,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      stateId: payload.stateId || null,
    },
    file,
    actorId,
  });

const updateStateRelease = async ({
  id,
  payload,
  file,
  actorId,
  actorStateId,
}) => {
  const updates = {};
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.releaseNo !== undefined) updates.releaseNo = payload.releaseNo || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;

  return patchWithDocument({
    model: db.stateRelease,
    entityType: ENTITY_TYPES.stateRelease,
    id,
    updates,
    file,
    actorId,
    actorStateId,
    label: "State release",
  });
};

const listStateReleases = async (opts) =>
  listWithRelations({
    model: db.stateRelease,
    entityType: ENTITY_TYPES.stateRelease,
    ...opts,
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
    ],
  });

module.exports = {
  ENTITY_TYPES,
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
  createInterestDepositToCfi,
  updateInterestDepositToCfi,
  listInterestDepositToCfi,
  createStateRelease,
  updateStateRelease,
  listStateReleases,
};

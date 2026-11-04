"use strict";

const path = require("path");
const fs = require("fs");
const { Op } = require("sequelize");
const db = require("../models");
const userService = require("./userService");
const { generateFinanceAdminExport } = require("../utils/financeAdminExport");
const {
  generateMotherSanctionDoc,
  writeMotherSanctionDocFile,
} = require("../utils/motherSanctionDoc");

const ENTITY_TYPES = {
  motherSanction: "MOTHER_SANCTION",
  cfiReturns: "CFI_RETURNS",
  cgoCentralRelease: "CGO_CENTRAL_RELEASE",
  interestRemit: "INTEREST_REMIT",
  interestDepositToCfi: "INTEREST_DEPOSIT_TO_CFI",
  stateRelease: "STATE_RELEASE",
};

const INTEREST_REMIT_MINISTRY_ROLES = [
  "Ministry Agency",
  "Ministry Admin",
];

const USER_ATTRIBUTES = ["Id", "name", "firstName", "lastName", "phoneNumber", "email"];

const normalizeOptionalId = (value) => {
  if (value == null || value === "") return null;
  return String(value);
};

const assertExactlyOneStateOrCgo = ({ stateId, cgoId }) => {
  const hasState = !!stateId;
  const hasCgo = !!cgoId;
  if (hasState === hasCgo) {
    const err = new Error("Exactly one of stateId or cgoId is required");
    err.statusCode = 400;
    throw err;
  }
};

const resolveCreateStateAndCgo = async (payload) => {
  const stateId = normalizeOptionalId(payload.stateId);
  const cgoId = normalizeOptionalId(payload.cgoId);
  assertExactlyOneStateOrCgo({ stateId, cgoId });

  if (stateId) {
    const state = await db.states.findByPk(stateId, { attributes: ["Id"] });
    if (!state) {
      const err = new Error("Invalid stateId");
      err.statusCode = 400;
      throw err;
    }
  }
  if (cgoId) {
    const cgo = await db.cgos.findByPk(cgoId, { attributes: ["Id"] });
    if (!cgo) {
      const err = new Error("Invalid cgoId");
      err.statusCode = 400;
      throw err;
    }
  }

  return { stateId, cgoId };
};

const buildStateOrCgoPatch = async (payload, existing) => {
  const hasState = Object.prototype.hasOwnProperty.call(payload, "stateId");
  const hasCgo = Object.prototype.hasOwnProperty.call(payload, "cgoId");
  if (!hasState && !hasCgo) return null;

  let stateId = existing.stateId || null;
  let cgoId = existing.cgoId || null;

  if (hasState) stateId = normalizeOptionalId(payload.stateId);
  if (hasCgo) cgoId = normalizeOptionalId(payload.cgoId);

  // Setting one side clears the other when only that side is sent
  if (hasState && !hasCgo && stateId) cgoId = null;
  if (hasCgo && !hasState && cgoId) stateId = null;

  assertExactlyOneStateOrCgo({ stateId, cgoId });

  if (stateId) {
    const state = await db.states.findByPk(stateId, { attributes: ["Id"] });
    if (!state) {
      const err = new Error("Invalid stateId");
      err.statusCode = 400;
      throw err;
    }
  }
  if (cgoId) {
    const cgo = await db.cgos.findByPk(cgoId, { attributes: ["Id"] });
    if (!cgo) {
      const err = new Error("Invalid cgoId");
      err.statusCode = 400;
      throw err;
    }
  }

  return { stateId, cgoId };
};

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

const userRoleInclude = () => ({
  model: db.roles,
  as: "role",
  attributes: ["Id", "name", "label"],
  required: false,
});

const userIncludes = () => [
  {
    model: db.users,
    as: "creator",
    attributes: USER_ATTRIBUTES,
    required: false,
    include: [userRoleInclude()],
  },
  {
    model: db.users,
    as: "updater",
    attributes: USER_ATTRIBUTES,
    required: false,
    include: [userRoleInclude()],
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

const cgoInclude = () => ({
  model: db.cgos,
  as: "cgo",
  attributes: ["Id", "name"],
  required: false,
});

const notFoundError = (label) => {
  const err = new Error(`${label} not found`);
  err.statusCode = 404;
  return err;
};

const resolveRefStatusIdByName = async (name) => {
  const status = await db.refStatuses.findOne({
    where: { name },
    attributes: ["Id"],
  });
  if (!status) {
    const err = new Error(`refStatuses row with name "${name}" not found`);
    err.statusCode = 400;
    throw err;
  }
  return status.Id;
};

const getActorRoleNameByUserId = async (actorId) => {
  if (!actorId) return null;
  const user = await db.users.findByPk(actorId, {
    attributes: ["Id", "roleId"],
    include: [
      {
        model: db.roles,
        as: "role",
        attributes: ["Id", "name"],
        required: false,
      },
    ],
  });
  return user?.role?.name || null;
};

const isInterestRemitMinistryRole = (roleName) =>
  INTEREST_REMIT_MINISTRY_ROLES.includes(roleName);

const motherSanctionIncludes = () => [
  stateInclude(),
  {
    model: db.financialYears,
    as: "financialYearDetails",
    attributes: ["Id", "value"],
    required: false,
  },
  {
    model: db.refStatuses,
    as: "statusDetails",
    attributes: ["Id", "name", "label"],
    required: false,
  },
  ...userIncludes(),
];

const formatMotherSanctionResponse = async (id, document = null) => {
  const loaded = await db.motherSanction.findByPk(id, {
    include: motherSanctionIncludes(),
  });
  if (!loaded) throw notFoundError("Mother sanction");

  const json = loaded.toJSON();
  let attachment = document;
  if (attachment === null) {
    attachment = await db.attachments.findOne({
      where: {
        entityId: id,
        entityType: ENTITY_TYPES.motherSanction,
      },
      order: [["createdAt", "DESC"]],
    });
  }

  return {
    ...json,
    creator: await decryptCreatorUpdaterFields(json.creator),
    updater: await decryptCreatorUpdaterFields(json.updater),
    document: attachment || null,
  };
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
  cgoId = null,
  financialYear = null,
  status = null,
  search = null,
  searchColumn = null,
  excel = false,
  extraIncludes = [],
}) => {
  const isExcel =
    excel === true || excel === "true" || excel === "1";

  const where = {};
  if (stateId) where.stateId = stateId;
  const modelHasCgoId = !!model?.rawAttributes?.cgoId;
  if (cgoId && modelHasCgoId) where.cgoId = cgoId;
  if (financialYear) where.financialYear = financialYear;
  if (status) where.status = status;
  if (searchColumn && search && String(search).trim()) {
    where[searchColumn] = { [Op.iLike]: `%${String(search).trim()}%` };
  }

  const include = [
    stateInclude(),
    ...(modelHasCgoId ? [cgoInclude()] : []),
    ...userIncludes(),
    ...extraIncludes,
  ];
  const order = [["createdAt", "DESC"]];

  if (isExcel) {
    const rows = await model.findAll({
      where,
      include,
      order,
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

    const exportPayload = await generateFinanceAdminExport(entityType, data);
    return {
      isExport: true,
      ...exportPayload,
    };
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.min(100, Math.max(1, parseInt(size, 10) || 10));
  const offset = (pageNum - 1) * sizeNum;

  const { count, rows } = await model.findAndCountAll({
    where,
    include,
    order,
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

const createMotherSanction = async ({ payload, actorId }) => {
  const allocated = parseOptionalNumber(payload.amountAllocated);
  if (allocated == null) {
    const err = new Error("amountAllocated is required");
    err.statusCode = 400;
    throw err;
  }

  const [state, financialYear, draftStatusId] = await Promise.all([
    db.states.findByPk(payload.stateId, {
      attributes: [
        "Id",
        "name",
        "pmjvkSharingRatio",
        "pmjvkSlsCode",
        "pmjvkBankName",
        "pmjvkBankAccount",
        "pmjvkIfscCode",
      ],
    }),
    db.financialYears.findByPk(payload.financialYear, {
      attributes: ["Id", "value"],
    }),
    resolveRefStatusIdByName("DRAFT"),
  ]);

  if (!state) {
    const err = new Error("Invalid stateId");
    err.statusCode = 400;
    throw err;
  }
  if (!financialYear) {
    const err = new Error("Invalid financialYear");
    err.statusCode = 400;
    throw err;
  }

  const { buffer, fileName } = generateMotherSanctionDoc({
    amountAllocatedLakhs: allocated,
    fyValue: financialYear.value,
    stateName: state.name,
    sharingRatioValue: state.pmjvkSharingRatio,
    pmjvkSlsCode: state.pmjvkSlsCode,
    pmjvkBankName: state.pmjvkBankName,
    pmjvkBankAccount: state.pmjvkBankAccount,
    pmjvkIfscCode: state.pmjvkIfscCode,
    sanctionNumber: payload.sanctionNumber,
  });

  const file = await writeMotherSanctionDocFile(buffer, fileName);

  try {
    const created = await createWithDocument({
      model: db.motherSanction,
      entityType: ENTITY_TYPES.motherSanction,
      data: {
        amountAllocated: allocated,
        releaseDate: payload.releaseDate || null,
        stateId: payload.stateId || null,
        sanctionNumber: payload.sanctionNumber || null,
        remarks: payload.remarks || null,
        financialYear: payload.financialYear || null,
        status: draftStatusId,
      },
      file,
      actorId,
    });

    return formatMotherSanctionResponse(created.Id, created.document);
  } catch (error) {
    if (file?.path && fs.existsSync(file.path)) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // ignore cleanup errors
      }
    }
    throw error;
  }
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

  // Document uploaded at approval time → mark as APPROVED
  if (file) {
    updates.status = await resolveRefStatusIdByName("APPROVED");
  }

  const updated = await patchWithDocument({
    model: db.motherSanction,
    entityType: ENTITY_TYPES.motherSanction,
    id,
    updates,
    file,
    actorId,
    label: "Mother sanction",
  });

  return formatMotherSanctionResponse(updated.Id, updated.document);
};

const listMotherSanctions = async (opts = {}) => {
  const { status, ...rest } = opts;
  let statusId = null;
  if (status && String(status).trim()) {
    statusId = await resolveRefStatusIdByName(String(status).trim());
  }

  return listWithRelations({
    model: db.motherSanction,
    entityType: ENTITY_TYPES.motherSanction,
    ...rest,
    status: statusId,
    searchColumn: "sanctionNumber",
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
      {
        model: db.refStatuses,
        as: "statusDetails",
        attributes: ["Id", "name", "label"],
        required: false,
      },
    ],
  });
};

// ─── CFI Returns ───────────────────────────────────────────────────

const createCfiReturn = async ({ payload, file, actorId }) => {
  const { stateId, cgoId } = await resolveCreateStateAndCgo(payload);

  return createWithDocument({
    model: db.cfiReturns,
    entityType: ENTITY_TYPES.cfiReturns,
    data: {
      amount: parseOptionalNumber(payload.amount),
      returnDate: payload.returnDate || null,
      stateId,
      cgoId,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });
};

const updateCfiReturn = async ({ id, payload, file, actorId }) => {
  const record = await db.cfiReturns.findByPk(id);
  if (!record) throw notFoundError("CFI return");

  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.returnDate !== undefined) updates.returnDate = payload.returnDate || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  const scopePatch = await buildStateOrCgoPatch(payload, record);
  if (scopePatch) {
    updates.stateId = scopePatch.stateId;
    updates.cgoId = scopePatch.cgoId;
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
    searchColumn: "sanctionNo",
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

const createCgoCentralRelease = async ({ payload, file, actorId }) => {
  const { stateId, cgoId } = await resolveCreateStateAndCgo(payload);

  return createWithDocument({
    model: db.cgoCentralRelease,
    entityType: ENTITY_TYPES.cgoCentralRelease,
    data: {
      amount: parseOptionalNumber(payload.amount),
      releaseDate: payload.releaseDate || null,
      stateId,
      cgoId,
      cgoType: payload.cgoType || null,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
    },
    file,
    actorId,
  });
};

const updateCgoCentralRelease = async ({ id, payload, file, actorId }) => {
  const record = await db.cgoCentralRelease.findByPk(id);
  if (!record) throw notFoundError("CGO central release");

  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.releaseDate !== undefined) updates.releaseDate = payload.releaseDate || null;
  if (payload.cgoType !== undefined) updates.cgoType = payload.cgoType || null;
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  const scopePatch = await buildStateOrCgoPatch(payload, record);
  if (scopePatch) {
    updates.stateId = scopePatch.stateId;
    updates.cgoId = scopePatch.cgoId;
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
    searchColumn: "sanctionNo",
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

const interestRemitIncludes = () => [
  stateInclude(),
  cgoInclude(),
  {
    model: db.financialYears,
    as: "financialYearDetails",
    attributes: ["Id", "value"],
    required: false,
  },
  {
    model: db.refStatuses,
    as: "statusDetails",
    attributes: ["Id", "name", "label"],
    required: false,
  },
  ...userIncludes(),
];

const formatInterestRemitResponse = async (id, document = null) => {
  const loaded = await db.interestRemit.findByPk(id, {
    include: interestRemitIncludes(),
  });
  if (!loaded) throw notFoundError("Interest remit");

  const json = loaded.toJSON();
  let attachment = document;
  if (attachment === null) {
    attachment = await db.attachments.findOne({
      where: {
        entityId: id,
        entityType: ENTITY_TYPES.interestRemit,
      },
      order: [["createdAt", "DESC"]],
    });
  }

  return {
    ...json,
    creator: await decryptCreatorUpdaterFields(json.creator),
    updater: await decryptCreatorUpdaterFields(json.updater),
    document: attachment || null,
  };
};

const createInterestRemit = async ({ payload, file, actorId }) => {
  const { stateId, cgoId } = await resolveCreateStateAndCgo(payload);
  const roleName = await getActorRoleNameByUserId(actorId);
  const statusName = isInterestRemitMinistryRole(roleName)
    ? "APPROVED"
    : "DRAFT";
  const statusId = await resolveRefStatusIdByName(statusName);

  const created = await createWithDocument({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    data: {
      amount: parseOptionalNumber(payload.amount),
      remittanceDate: payload.remittanceDate || null,
      stateId,
      cgoId,
      sanctionNo: payload.sanctionNo || null,
      remarks: payload.remarks || null,
      financialYear: payload.financialYear || null,
      status: statusId,
    },
    file,
    actorId,
  });

  return formatInterestRemitResponse(created.Id, created.document);
};

const updateInterestRemit = async ({ id, payload, file, actorId }) => {
  const record = await db.interestRemit.findByPk(id);
  if (!record) throw notFoundError("Interest remit");

  const updates = {};
  if (payload.amount !== undefined) updates.amount = parseOptionalNumber(payload.amount);
  if (payload.remittanceDate !== undefined) {
    updates.remittanceDate = payload.remittanceDate || null;
  }
  if (payload.sanctionNo !== undefined) updates.sanctionNo = payload.sanctionNo || null;
  if (payload.remarks !== undefined) updates.remarks = payload.remarks || null;
  if (payload.financialYear !== undefined) {
    updates.financialYear = payload.financialYear || null;
  }

  const scopePatch = await buildStateOrCgoPatch(payload, record);
  if (scopePatch) {
    updates.stateId = scopePatch.stateId;
    updates.cgoId = scopePatch.cgoId;
  }

  const updated = await patchWithDocument({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    id,
    updates,
    file,
    actorId,
    label: "Interest remit",
  });

  return formatInterestRemitResponse(updated.Id, updated.document);
};

const actionInterestRemit = async ({ id, type, actorId }) => {
  const roleName = await getActorRoleNameByUserId(actorId);
  if (!isInterestRemitMinistryRole(roleName)) {
    throw forbiddenError(
      "Only Ministry Agency or Ministry Admin can approve or reject interest remit"
    );
  }

  const actionType = String(type || "").trim().toLowerCase();
  if (actionType !== "approve" && actionType !== "reject") {
    const err = new Error('type must be "approve" or "reject"');
    err.statusCode = 400;
    throw err;
  }

  const record = await db.interestRemit.findByPk(id);
  if (!record) throw notFoundError("Interest remit");

  const statusName = actionType === "approve" ? "APPROVED" : "REJECTED";
  await record.update({
    status: await resolveRefStatusIdByName(statusName),
    updatedBy: actorId || null,
  });

  return formatInterestRemitResponse(record.Id);
};

const listInterestRemits = async (opts = {}) => {
  const { status, ...rest } = opts;
  let statusId = null;
  if (status && String(status).trim()) {
    statusId = await resolveRefStatusIdByName(String(status).trim());
  }

  return listWithRelations({
    model: db.interestRemit,
    entityType: ENTITY_TYPES.interestRemit,
    ...rest,
    status: statusId,
    searchColumn: "sanctionNo",
    extraIncludes: [
      {
        model: db.financialYears,
        as: "financialYearDetails",
        attributes: ["Id", "value"],
        required: false,
      },
      {
        model: db.refStatuses,
        as: "statusDetails",
        attributes: ["Id", "name", "label"],
        required: false,
      },
    ],
  });
};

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
      releaseDate: payload.releaseDate || null,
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
  if (payload.releaseDate !== undefined) updates.releaseDate = payload.releaseDate || null;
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
  actionInterestRemit,
  listInterestRemits,
  createInterestDepositToCfi,
  updateInterestDepositToCfi,
  listInterestDepositToCfi,
  createStateRelease,
  updateStateRelease,
  listStateReleases,
};

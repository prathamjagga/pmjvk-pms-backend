"use strict";

const { Op } = require("sequelize");
const db = require("../models");
const userService = require("./userService");

const GROUND_PERSON_ROLE = "nirdpr ground person";

const SUBMIT_ACTIONS = new Set(["tool1", "tool2", "final"]);
const IMMUTABLE_FIELDS = new Set([
  "Id",
  "id",
  "createdAt",
  "updatedAt",
  "status",
  "tool1Submitted",
  "tool2Submitted",
]);

const escapeLike = (value) =>
  String(value).replace(/([\\%_])/g, "\\$1");

const monitoredUnitWhere = {
  isNirdprMonitored: true,
  [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
};

const unitListAttributes = [
  "Id",
  "unitCode",
  "titleOrProjectName",
  "projectId",
  "unitCost",
  "nirdprResponseId",
  "nigraniCurrentStatus",
];

const unitListIncludes = [
  {
    model: db.blocks,
    as: "block",
    attributes: ["name"],
    required: false,
  },
  {
    model: db.districts,
    as: "district",
    attributes: ["name"],
    required: false,
  },
  {
    model: db.nirdprResponses,
    as: "nirdprResponse",
    attributes: ["status"],
    required: false,
  },
  {
    model: db.projects,
    as: "project",
    attributes: ["Id", "projectUniqueId", "projectName"],
    required: true,
    include: [
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
        required: false,
      },
      {
        model: db.projectTypes,
        as: "projectType",
        attributes: ["name"],
        required: false,
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: ["totalProjectCost"],
        required: false,
      },
    ],
  },
];

const mapNirdprUnit = (row) => {
  const unit = row.get({ plain: true });
  const project = unit.project || {};

  return {
    Id: unit.Id,
    unitCode: unit.unitCode,
    titleOrProjectName: unit.titleOrProjectName,
    projectId: unit.projectId,
    unitCost: unit.unitCost,
    nigraniCurrentStatus: unit.nigraniCurrentStatus || null,
    nirdprResponseId: unit.nirdprResponseId || null,
    block: unit.block ? { name: unit.block.name } : null,
    district: unit.district ? { name: unit.district.name } : null,
    nirdprResponse: unit.nirdprResponse
      ? { status: unit.nirdprResponse.status }
      : null,
    project: {
      projectCode: project.projectUniqueId || null,
      projectUniqueId: project.projectUniqueId || null,
      projectName: project.projectName || null,
      totalProjectCost: project.financialDetails?.totalProjectCost ?? null,
      state: project.state ? { name: project.state.name } : null,
      yearApproval: project.approvalFinancialYear
        ? { value: project.approvalFinancialYear.value }
        : null,
      projectType: project.projectType
        ? { name: project.projectType.name }
        : null,
    },
  };
};

const listNirdprUnits = async ({
  page = 1,
  limit = 20,
  search = "",
  assignedUserId,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;

  const where = { ...monitoredUnitWhere };
  const include = [...unitListIncludes];
  const assigneeId = String(assignedUserId || "").trim();
  if (assigneeId) {
    include.push({
      model: db.nirdprUnitAssignments,
      as: "nirdprAssignment",
      attributes: [],
      required: true,
      where: { userId: assigneeId },
    });
  }

  const term = String(search || "").trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    where[Op.and] = [
      {
        [Op.or]: [
          { unitCode: { [Op.iLike]: pattern } },
          { titleOrProjectName: { [Op.iLike]: pattern } },
          { "$project.projectUniqueId$": { [Op.iLike]: pattern } },
          { "$project.projectName$": { [Op.iLike]: pattern } },
          { "$block.name$": { [Op.iLike]: pattern } },
          { "$district.name$": { [Op.iLike]: pattern } },
          { "$project.state.name$": { [Op.iLike]: pattern } },
        ],
      },
    ];
  }

  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    where,
    attributes: unitListAttributes,
    include,
    order: [
      ["unitCode", "ASC"],
      ["Id", "ASC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
    col: "Id",
    subQuery: false,
  });

  const data = rows.map(mapNirdprUnit);

  return {
    data,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum) || 0,
    },
  };
};

const getNirdprUnitById = async (id) => {
  const unitId = String(id || "").trim();
  if (!unitId) {
    const error = new Error("Id is required");
    error.statusCode = 400;
    throw error;
  }

  const unit = await db.projectUnitDetails.findOne({
    where: { ...monitoredUnitWhere, Id: unitId },
    attributes: unitListAttributes,
    include: unitListIncludes,
  });

  if (!unit) {
    const error = new Error("NIRDPR unit not found");
    error.statusCode = 404;
    throw error;
  }

  return mapNirdprUnit(unit);
};

const getNirdprResponseById = async (id) => {
  const responseId = String(id || "").trim();
  if (!responseId) {
    const error = new Error("Id is required");
    error.statusCode = 400;
    throw error;
  }

  const response = await db.nirdprResponses.findByPk(responseId);
  if (!response) {
    const error = new Error("NIRDPR response not found");
    error.statusCode = 404;
    throw error;
  }

  return response;
};

const createValidationError = (errors) => {
  const error = new Error(
    errors.length === 1
      ? errors[0]
      : `Validation failed for ${errors.length} fields`
  );
  error.statusCode = 400;
  error.errors = errors;
  return error;
};

const getAttributeTypeKey = (attribute) =>
  attribute?.type?.key || attribute?.type?.constructor?.key || null;

const getStringMaxLength = (attribute) => {
  const type = attribute?.type;
  if (!type) return null;
  if (typeof type.options?.length === "number") return type.options.length;
  if (typeof type._length === "number") return type._length;
  return null;
};

const isValidDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const isValidDateTime = (value) => {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value !== "string" || value.trim() === "") return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime());
};

const isIntegerValue = (value) => {
  if (typeof value === "number") {
    return Number.isInteger(value);
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return true;
  }
  return false;
};

const isDecimalValue = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    return Number.isFinite(Number(value));
  }
  return false;
};

const validateFieldAgainstAttribute = (field, value, attribute) => {
  if (value === null) {
    if (attribute.allowNull === false) {
      return `${field} cannot be null`;
    }
    return null;
  }

  if (value === undefined) {
    return null;
  }

  const typeKey = getAttributeTypeKey(attribute);

  switch (typeKey) {
    case "STRING": {
      if (typeof value !== "string") {
        return `${field} must be a string`;
      }
      const maxLength = getStringMaxLength(attribute);
      if (maxLength != null && value.length > maxLength) {
        return `${field} must be at most ${maxLength} characters`;
      }
      return null;
    }
    case "TEXT": {
      if (typeof value !== "string") {
        return `${field} must be a string`;
      }
      return null;
    }
    case "BOOLEAN": {
      if (typeof value !== "boolean") {
        return `${field} must be a boolean`;
      }
      return null;
    }
    case "INTEGER": {
      if (!isIntegerValue(value)) {
        return `${field} must be an integer`;
      }
      return null;
    }
    case "DECIMAL":
    case "DOUBLE":
    case "FLOAT": {
      if (!isDecimalValue(value)) {
        return `${field} must be a number`;
      }
      return null;
    }
    case "DATEONLY": {
      if (!isValidDateOnly(value)) {
        return `${field} must be a date in YYYY-MM-DD format`;
      }
      return null;
    }
    case "DATE": {
      if (!isValidDateTime(value)) {
        return `${field} must be a valid date-time`;
      }
      return null;
    }
    case "JSONB":
    case "JSON": {
      if (typeof value !== "object") {
        return `${field} must be a JSON object or array`;
      }
      return null;
    }
    default:
      return null;
  }
};

const pickAndValidateUpdatableFields = (payload = {}) => {
  const attributes = db.nirdprResponses.rawAttributes;
  const updates = {};
  const errors = [];

  for (const key of Object.keys(attributes)) {
    if (IMMUTABLE_FIELDS.has(key)) continue;
    updates[key] = null;
  }

  let hasFieldUpdates = false;
  for (const [key, value] of Object.entries(payload || {})) {
    if (IMMUTABLE_FIELDS.has(key)) {
      errors.push(`${key} cannot be updated directly`);
      continue;
    }

    if (!Object.prototype.hasOwnProperty.call(attributes, key)) {
      errors.push(`${key} is not a valid field`);
      continue;
    }

    const fieldError = validateFieldAgainstAttribute(
      key,
      value,
      attributes[key]
    );
    if (fieldError) {
      errors.push(fieldError);
      continue;
    }

    updates[key] = value;
    hasFieldUpdates = true;
  }

  if (errors.length) {
    throw createValidationError(errors);
  }

  return { updates, hasFieldUpdates };
};

const updateNirdprResponse = async ({ id, payload = {}, submit } = {}) => {
  const response = await getNirdprResponseById(id);
  const { updates, hasFieldUpdates } = pickAndValidateUpdatableFields(payload);

  const submitAction =
    submit === undefined || submit === null || submit === ""
      ? null
      : String(submit).trim().toLowerCase();

  if (submitAction && !SUBMIT_ACTIONS.has(submitAction)) {
    throw createValidationError([
      "submit must be one of: tool1, tool2, final",
    ]);
  }

  if (submitAction === "tool1") {
    updates.tool1Submitted = true;
  } else if (submitAction === "tool2") {
    updates.tool2Submitted = true;
  } else if (submitAction === "final") {
    updates.tool1Submitted = true;
    updates.tool2Submitted = true;
    updates.status = "Completed";
  }

  if (
    hasFieldUpdates &&
    response.status === "Not Started" &&
    submitAction !== "final"
  ) {
    updates.status = "In Draft";
  }

  if (Object.keys(updates).length === 0) {
    return response;
  }

  await response.update(updates);
  return response;
};

const httpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const normalizeUnitIds = (unitIds) => {
  if (!Array.isArray(unitIds)) {
    throw httpError("unitIds must be an array", 400);
  }
  return [
    ...new Set(
      unitIds.map((id) => String(id || "").trim()).filter(Boolean)
    ),
  ];
};

const groundPersonWhere = () =>
  db.sequelize.where(
    db.sequelize.fn("LOWER", db.sequelize.col("role.name")),
    GROUND_PERSON_ROLE
  );

const assertGroundPerson = async (userId) => {
  const user = await db.users.findOne({
    where: {
      Id: userId,
      isActive: true,
      isDeleted: 0,
    },
    attributes: ["Id"],
    include: [
      {
        model: db.roles,
        as: "role",
        attributes: ["name"],
        required: true,
        where: groundPersonWhere(),
      },
    ],
  });

  if (!user) {
    throw httpError(
      'Assignee must be an active user with role "nirdpr ground person"',
      400
    );
  }

  return user;
};

const assertMonitoredUnits = async (unitIds) => {
  if (!unitIds.length) return;
  const units = await db.projectUnitDetails.findAll({
    where: { ...monitoredUnitWhere, Id: { [Op.in]: unitIds } },
    attributes: ["Id"],
  });
  if (units.length === unitIds.length) return;

  const found = new Set(units.map((unit) => unit.Id));
  const missing = unitIds.filter((id) => !found.has(id));
  throw httpError(
    `These units are not NIRDPR monitored units: ${missing.join(", ")}`,
    400
  );
};

const mapAssignment = async (row) => {
  const assignment = row.get({ plain: true });
  const user = assignment.user || {};
  const unit = assignment.unit || {};
  const project = unit.project || {};

  return {
    Id: assignment.Id,
    userId: assignment.userId,
    projectUnitId: assignment.projectUnitId,
    assignedBy: assignment.assignedBy || null,
    user: assignment.user
      ? {
          Id: user.Id,
          name: await userService.decryptFieldIfEncrypted(user.name),
          username: await userService.decryptFieldIfEncrypted(user.username),
        }
      : null,
    unit: assignment.unit
      ? {
          Id: unit.Id,
          unitCode: unit.unitCode || null,
          titleOrProjectName: unit.titleOrProjectName || null,
          projectUniqueId: project.projectUniqueId || null,
        }
      : null,
  };
};

const assignmentIncludes = [
  {
    model: db.users,
    as: "user",
    attributes: ["Id", "name", "username"],
    required: false,
  },
  {
    model: db.projectUnitDetails,
    as: "unit",
    attributes: ["Id", "unitCode", "titleOrProjectName"],
    required: false,
    include: [
      {
        model: db.projects,
        as: "project",
        attributes: ["projectUniqueId"],
        required: false,
      },
    ],
  },
];

const listNirdprAssignees = async () => {
  const users = await db.users.findAll({
    where: { isActive: true, isDeleted: 0 },
    attributes: ["Id", "name", "username"],
    include: [
      {
        model: db.roles,
        as: "role",
        attributes: [],
        required: true,
        where: groundPersonWhere(),
      },
    ],
    order: [["name", "ASC"], ["Id", "ASC"]],
  });

  const counts = await db.nirdprUnitAssignments.findAll({
    attributes: [
      "userId",
      [db.sequelize.fn("COUNT", db.sequelize.col("Id")), "assignmentCount"],
    ],
    group: ["userId"],
    raw: true,
  });
  const countByUser = new Map(
    counts.map((row) => [row.userId, Number(row.assignmentCount) || 0])
  );

  return Promise.all(
    users.map(async (row) => {
      const user = row.get({ plain: true });
      return {
        Id: user.Id,
        name: await userService.decryptFieldIfEncrypted(user.name),
        username: await userService.decryptFieldIfEncrypted(user.username),
        assignmentCount: countByUser.get(user.Id) || 0,
      };
    })
  );
};

const listNirdprAssignments = async ({
  page = 1,
  limit = 200,
  userId,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 200));
  const offset = (pageNum - 1) * limitNum;
  const where = {};
  const assigneeId = String(userId || "").trim();
  if (assigneeId) where.userId = assigneeId;

  const { count, rows } = await db.nirdprUnitAssignments.findAndCountAll({
    where,
    include: assignmentIncludes,
    order: [
      ["createdAt", "ASC"],
      ["Id", "ASC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
    col: "Id",
  });

  return {
    data: await Promise.all(rows.map(mapAssignment)),
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum) || 0,
    },
  };
};

const saveNirdprAssignments = async ({ userId, unitIds, assignedBy } = {}) => {
  const assigneeId = String(userId || "").trim();
  if (!assigneeId) throw httpError("userId is required", 400);

  const ids = normalizeUnitIds(unitIds);
  await assertGroundPerson(assigneeId);
  await assertMonitoredUnits(ids);

  await db.sequelize.transaction(async (transaction) => {
    await db.nirdprUnitAssignments.destroy({
      where: {
        userId: assigneeId,
        ...(ids.length ? { projectUnitId: { [Op.notIn]: ids } } : {}),
      },
      transaction,
    });

    if (!ids.length) return;

    const existing = await db.nirdprUnitAssignments.findAll({
      where: { projectUnitId: { [Op.in]: ids } },
      transaction,
    });
    const byUnit = new Map(existing.map((row) => [row.projectUnitId, row]));

    for (const unitId of ids) {
      const row = byUnit.get(unitId);
      if (!row) {
        await db.nirdprUnitAssignments.create(
          {
            userId: assigneeId,
            projectUnitId: unitId,
            assignedBy: assignedBy || null,
          },
          { transaction }
        );
        continue;
      }
      if (row.userId !== assigneeId || row.assignedBy !== (assignedBy || null)) {
        await row.update(
          { userId: assigneeId, assignedBy: assignedBy || null },
          { transaction }
        );
      }
    }
  });

  return listNirdprAssignments({ userId: assigneeId, page: 1, limit: 200 });
};

const removeNirdprAssignments = async ({ unitIds } = {}) => {
  const ids = normalizeUnitIds(unitIds);
  if (!ids.length) throw httpError("unitIds is required", 400);

  const removed = await db.nirdprUnitAssignments.destroy({
    where: { projectUnitId: { [Op.in]: ids } },
  });

  return { removed };
};

module.exports = {
  listNirdprUnits,
  getNirdprUnitById,
  getNirdprResponseById,
  updateNirdprResponse,
  listNirdprAssignees,
  listNirdprAssignments,
  saveNirdprAssignments,
  removeNirdprAssignments,
};

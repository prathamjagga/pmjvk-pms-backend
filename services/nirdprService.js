"use strict";

const { Op } = require("sequelize");
const db = require("../models");
const userService = require("./userService");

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

const UNASSIGNED_UNIT_SQL = `NOT EXISTS (
  SELECT 1
  FROM "nirdprUnitAssignments" nua
  WHERE nua."projectUnitId" = "projectUnitDetails"."Id"
)`;

const UNIT_ASSIGNED_SQL = `EXISTS (
  SELECT 1
  FROM "nirdprUnitAssignments" nua
  WHERE nua."projectUnitId" = "projectUnitDetails"."Id"
)`;

const listNirdprUnits = async ({
  page = 1,
  limit = 20,
  search = "",
  assignedUserId,
  unassignedOnly = false,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;

  const where = { ...monitoredUnitWhere };
  const include = [...unitListIncludes];
  const andConditions = [];
  const assigneeId = String(assignedUserId || "").trim();
  if (assigneeId) {
    include.push({
      model: db.nirdprUnitAssignments,
      as: "nirdprAssignments",
      attributes: [],
      required: true,
      where: { userId: assigneeId },
    });
  } else if (unassignedOnly) {
    andConditions.push(db.sequelize.literal(UNASSIGNED_UNIT_SQL));
  }

  const term = String(search || "").trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    andConditions.push({
      [Op.or]: [
        { unitCode: { [Op.iLike]: pattern } },
        { titleOrProjectName: { [Op.iLike]: pattern } },
        { "$project.projectUniqueId$": { [Op.iLike]: pattern } },
        { "$project.projectName$": { [Op.iLike]: pattern } },
        { "$block.name$": { [Op.iLike]: pattern } },
        { "$district.name$": { [Op.iLike]: pattern } },
        { "$project.state.name$": { [Op.iLike]: pattern } },
      ],
    });
  }

  if (andConditions.length) {
    where[Op.and] = andConditions;
  }

  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    where,
    attributes: [...unitListAttributes, [db.sequelize.literal(UNIT_ASSIGNED_SQL), "assigned"]],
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

  const data = rows.map((row) => {
    const assigned = row.get("assigned");
    return {
      ...mapNirdprUnit(row),
      assigned: assigned === true || assigned === 1 || assigned === "t" || assigned === "true",
    };
  });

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

const pickAndValidateUpdatableFields = (payload = {}, { replace = true } = {}) => {
  const attributes = db.nirdprResponses.rawAttributes;
  const updates = {};
  const errors = [];

  if (replace) {
    for (const key of Object.keys(attributes)) {
      if (IMMUTABLE_FIELDS.has(key)) continue;
      updates[key] = null;
    }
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

const updateNirdprResponse = async ({
  id,
  payload = {},
  submit,
  replace = true,
} = {}) => {
  const response = await getNirdprResponseById(id);
  const { updates, hasFieldUpdates } = pickAndValidateUpdatableFields(payload, {
    replace,
  });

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
    updates.tool1Submitted = true;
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

const assertActiveUser = async (userId) => {
  const user = await db.users.findOne({
    where: {
      Id: userId,
      isActive: true,
      isDeleted: 0,
    },
    attributes: ["Id"],
  });

  if (!user) {
    throw httpError("Assignee must be an active user", 400);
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

const listNirdprAssignments = async ({ userId } = {}) => {
  const where = {};
  const assigneeId = String(userId || "").trim();
  if (assigneeId) where.userId = assigneeId;

  const rows = await db.nirdprUnitAssignments.findAll({
    where,
    include: assignmentIncludes,
    order: [
      ["createdAt", "ASC"],
      ["Id", "ASC"],
    ],
  });

  return Promise.all(rows.map(mapAssignment));
};

const saveNirdprAssignments = async ({ userId, unitIds, assignedBy } = {}) => {
  const assigneeId = String(userId || "").trim();
  if (!assigneeId) throw httpError("userId is required", 400);

  const ids = normalizeUnitIds(unitIds);
  await assertActiveUser(assigneeId);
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
      where: {
        userId: assigneeId,
        projectUnitId: { [Op.in]: ids },
      },
      transaction,
    });
    const ownedUnitIds = new Set(existing.map((row) => row.projectUnitId));

    for (const unitId of ids) {
      if (ownedUnitIds.has(unitId)) continue;
      await db.nirdprUnitAssignments.create(
        {
          userId: assigneeId,
          projectUnitId: unitId,
          assignedBy: assignedBy || null,
        },
        { transaction }
      );
    }
  });

  return listNirdprAssignments({ userId: assigneeId });
};

const removeNirdprAssignments = async ({ unitIds } = {}) => {
  const ids = normalizeUnitIds(unitIds);
  if (!ids.length) throw httpError("unitIds is required", 400);

  const removed = await db.nirdprUnitAssignments.destroy({
    where: { projectUnitId: { [Op.in]: ids } },
  });

  return { removed };
};

const NIRDPR_OFFICER_ROLE_NAME = "NIRDPR Officer";

/**
 * Unfiltered NIRDPR counts.
 * totalUnits is every nirdprResponses row.
 * assignedUnits is distinct projectUnitId on nirdprUnitAssignments.
 * unassigned is totalUnits minus assignedUnits.
 * officers is active, non-deleted users whose role name is NIRDPR Officer.
 */
const getNirdprStats = async () => {
  const [row] = await db.sequelize.query(
    `SELECT
       (SELECT COUNT(*) FROM "nirdprResponses") AS "totalUnits",
       (SELECT COUNT(DISTINCT "projectUnitId") FROM "nirdprUnitAssignments") AS "assignedUnits",
       (SELECT COUNT(*)
          FROM users u
          JOIN roles ro ON ro."Id" = u."roleId"
         WHERE ro."name" = :officerRole
           AND u."isActive" = true
           AND (u."isDeleted" IS NULL OR u."isDeleted" = 0)) AS "officers"`,
    {
      replacements: { officerRole: NIRDPR_OFFICER_ROLE_NAME },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  const totalUnits = toCount(row && row.totalUnits);
  const assignedUnits = toCount(row && row.assignedUnits);

  return {
    totalNirdprUnits: totalUnits,
    totalAssignedNirdprUnits: assignedUnits,
    unassigned: totalUnits - assignedUnits,
    totalNirdprOfficers: toCount(row && row.officers),
  };
};

const toCount = (value) => Number(value) || 0;
const toPercent = (part, whole) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

/**
 * Counts for the NIRDPR dashboard cards. Always scoped to userId (logged-in officer).
 * Optional filters: stateId, projectTypeId (asset type),
 * search (unit code/name, project ID/name, block, district, state).
 * A unit is "allotted" when it is assigned to that officer. A form is completed
 * when both tool1Submitted and tool2Submitted are true, or status is Completed.
 * Draft / not-started split among the rest uses status only.
 */
const getNirdprSummary = async ({ stateId, projectTypeId, userId, search } = {}) => {
  const conditions = [
    `pud."isNirdprMonitored" = true`,
    `(pud."isDeleted" IS NULL OR pud."isDeleted" = 0)`,
  ];
  const replacements = { officerRole: NIRDPR_OFFICER_ROLE_NAME };

  const state = String(stateId || "").trim();
  if (state) {
    conditions.push(`p."stateId" = :stateId`);
    replacements.stateId = state;
  }
  const projectType = String(projectTypeId || "").trim();
  if (projectType) {
    conditions.push(`p."projectTypeId" = :projectTypeId`);
    replacements.projectTypeId = projectType;
  }
  const officer = String(userId || "").trim();
  if (officer) {
    conditions.push(`EXISTS (SELECT 1 FROM "nirdprUnitAssignments" f
                             WHERE f."projectUnitId" = pud."Id" AND f."userId" = :userId)`);
    replacements.userId = officer;
  }
  const term = String(search || "").trim();
  if (term) {
    conditions.push(`(pud."unitCode" ILIKE :search OR pud."titleOrProjectName" ILIKE :search
                      OR p."projectUniqueId" ILIKE :search OR p."projectName" ILIKE :search
                      OR b."name" ILIKE :search OR d."name" ILIKE :search OR s."name" ILIKE :search)`);
    replacements.search = `%${escapeLike(term)}%`;
  }

  const [row] = await db.sequelize.query(
    `WITH units AS (
       SELECT pud."Id",
              p."stateId",
              p."projectTypeId",
              EXISTS (SELECT 1 FROM "nirdprUnitAssignments" a
                      WHERE a."projectUnitId" = pud."Id") AS allotted,
              COALESCE(r."status", 'Not Started') AS "formStatus",
              (
                (COALESCE(r."tool1Submitted", false) = true
                 AND COALESCE(r."tool2Submitted", false) = true)
                OR COALESCE(r."status", 'Not Started') = 'Completed'
              ) AS "isCompleted"
       FROM "projectUnitDetails" pud
       JOIN projects p          ON p."Id" = pud."projectId"
       LEFT JOIN blocks b       ON b."Id" = pud."blockId"
       LEFT JOIN districts d    ON d."Id" = pud."districtId"
       LEFT JOIN states s       ON s."Id" = p."stateId"
       LEFT JOIN "nirdprResponses" r ON r."Id" = pud."nirdprResponseId"
       WHERE ${conditions.join(" AND ")}
     ),
     officers AS (
       SELECT u."Id", u."isActive"
       FROM users u
       JOIN roles ro ON ro."Id" = u."roleId"
       WHERE ro."name" = :officerRole
         AND (u."isDeleted" IS NULL OR u."isDeleted" = 0)
     )
     SELECT
       (SELECT COUNT(*) FROM units)                                        AS "totalUnits",
       (SELECT COUNT(DISTINCT "stateId") FROM units)                       AS "states",
       (SELECT COUNT(DISTINCT "projectTypeId") FROM units)                 AS "assetTypes",
       (SELECT COUNT(*) FROM units WHERE allotted)                         AS "allotted",
       (SELECT COUNT(*) FROM units WHERE allotted AND "isCompleted")       AS "submitted",
       (SELECT COUNT(*) FROM units WHERE allotted AND NOT "isCompleted"
                 AND "formStatus" = 'In Draft')                            AS "inDraft",
       (SELECT COUNT(*) FROM units WHERE allotted AND NOT "isCompleted"
                 AND "formStatus" <> 'In Draft')                           AS "notStarted",
       (SELECT COUNT(*) FROM officers)                                     AS "officers",
       (SELECT COUNT(*) FROM officers WHERE "isActive" = true)             AS "activeOfficers",
       (SELECT COUNT(DISTINCT a."userId")
          FROM "nirdprUnitAssignments" a
          JOIN units un ON un."Id" = a."projectUnitId"
          JOIN officers o ON o."Id" = a."userId")                          AS "officersWithUnits"`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const totalUnits = toCount(row.totalUnits);
  const allotted = toCount(row.allotted);
  const submitted = toCount(row.submitted);
  const inDraft = toCount(row.inDraft);
  const notStarted = toCount(row.notStarted);

  return {
    totalUnits: {
      count: totalUnits,
      states: toCount(row.states),
      assetTypes: toCount(row.assetTypes),
    },
    allotted: { count: allotted, percentOfUnits: toPercent(allotted, totalUnits) },
    notAllotted: { count: totalUnits - allotted },
    officers: {
      count: toCount(row.officers),
      active: toCount(row.activeOfficers),
      withUnits: toCount(row.officersWithUnits),
    },
    formsSubmitted: { count: submitted, percentOfAllotted: toPercent(submitted, allotted) },
    yetToSubmit: { count: inDraft + notStarted, inDraft, notStarted },
  };
};

/** Logged-in user's details for the NIRDPR dashboard header (names/email decrypted). */
const getNirdprUserDetails = async (userId) => {
  const id = String(userId || "").trim();
  if (!id) return null;

  const user = await db.users.findByPk(id, {
    attributes: ["Id", "name", "firstName", "lastName", "username", "email", "designation", "isActive"],
    include: [
      { model: db.roles, as: "role", attributes: ["Id", "name", "label"], required: false },
      { model: db.states, as: "state", attributes: ["Id", "name"], required: false },
      { model: db.districts, as: "district", attributes: ["Id", "name"], required: false },
    ],
  });
  if (!user) return null;

  const plain = user.get({ plain: true });
  const [name, firstName, lastName, username, email] = await Promise.all(
    [plain.name, plain.firstName, plain.lastName, plain.username, plain.email].map(
      (value) => userService.decryptFieldIfEncrypted(value)
    )
  );

  return {
    Id: plain.Id,
    name: name || [firstName, lastName].filter(Boolean).join(" ") || null,
    firstName: firstName || null,
    lastName: lastName || null,
    username: username || null,
    email: email || null,
    designation: plain.designation || null,
    isActive: plain.isActive,
    role: plain.role ? { Id: plain.role.Id, name: plain.role.name, label: plain.role.label } : null,
    state: plain.state ? { Id: plain.state.Id, name: plain.state.name } : null,
    district: plain.district ? { Id: plain.district.Id, name: plain.district.name } : null,
  };
};

module.exports = {
  getNirdprStats,
  getNirdprSummary,
  getNirdprUserDetails,
  listNirdprUnits,
  getNirdprUnitById,
  getNirdprResponseById,
  updateNirdprResponse,
  listNirdprAssignees,
  listNirdprAssignments,
  saveNirdprAssignments,
  removeNirdprAssignments,
};

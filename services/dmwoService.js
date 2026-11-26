"use strict";

const { Op } = require("sequelize");
const db = require("../models");

const SUBMIT_ACTIONS = new Set(["tool1", "tool2"]);
const IMMUTABLE_FIELDS = new Set([
  "Id",
  "id",
  "unitId",
  "createdAt",
  "updatedAt",
  "tool1Submitted",
  "tool2Submitted",
]);

const activeUnitWhere = {
  [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
};

const httpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const requireUnitId = (unitId) => {
  const id = String(unitId || "").trim();
  if (!id) throw httpError("unitId is required", 400);
  return id;
};

const getDmwoResponseByUnitId = async (unitId) => {
  const id = requireUnitId(unitId);
  const response = await db.dmwoResponses.findOne({ where: { unitId: id } });
  if (!response) throw httpError("DMWO response not found", 404);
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
  return !Number.isNaN(new Date(value).getTime());
};

const isIntegerValue = (value) => {
  if (typeof value === "number") return Number.isInteger(value);
  return typeof value === "string" && /^-?\d+$/.test(value.trim());
};

const isDecimalValue = (value) => {
  if (typeof value === "number") return Number.isFinite(value);
  return (
    typeof value === "string" &&
    value.trim() !== "" &&
    Number.isFinite(Number(value))
  );
};

const validateFieldAgainstAttribute = (field, value, attribute) => {
  if (value === null) {
    if (attribute.allowNull === false) return `${field} cannot be null`;
    return null;
  }
  if (value === undefined) return null;

  switch (getAttributeTypeKey(attribute)) {
    case "STRING": {
      if (typeof value !== "string") return `${field} must be a string`;
      const maxLength = getStringMaxLength(attribute);
      if (maxLength != null && value.length > maxLength) {
        return `${field} must be at most ${maxLength} characters`;
      }
      return null;
    }
    case "TEXT":
      return typeof value === "string" ? null : `${field} must be a string`;
    case "BOOLEAN":
      return typeof value === "boolean" ? null : `${field} must be a boolean`;
    case "INTEGER":
      return isIntegerValue(value) ? null : `${field} must be an integer`;
    case "DECIMAL":
    case "DOUBLE":
    case "FLOAT":
      return isDecimalValue(value) ? null : `${field} must be a number`;
    case "DATEONLY":
      return isValidDateOnly(value)
        ? null
        : `${field} must be a date in YYYY-MM-DD format`;
    case "DATE":
      return isValidDateTime(value) ? null : `${field} must be a valid date-time`;
    case "JSONB":
    case "JSON":
      return typeof value === "object"
        ? null
        : `${field} must be a JSON object or array`;
    default:
      return null;
  }
};

const pickAndValidateUpdatableFields = (payload = {}) => {
  const attributes = db.dmwoResponses.rawAttributes;
  const updates = {};
  const errors = [];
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

  if (errors.length) throw createValidationError(errors);
  return { updates, hasFieldUpdates };
};

const assertActiveUnit = async (unitId) => {
  const unit = await db.projectUnitDetails.findOne({
    where: { ...activeUnitWhere, Id: unitId },
    attributes: ["Id"],
  });
  if (!unit) throw httpError("Unit not found", 404);
  return unit;
};

const isUniqueViolation = (error) =>
  error?.name === "SequelizeUniqueConstraintError" ||
  error?.parent?.code === "23505";

const findOrCreateDmwoResponse = async (unitId) => {
  const existing = await db.dmwoResponses.findOne({ where: { unitId } });
  if (existing) return existing;

  try {
    return await db.dmwoResponses.create({ unitId });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await db.dmwoResponses.findOne({ where: { unitId } });
    if (raced) return raced;
    throw error;
  }
};

const saveDmwoResponse = async ({ unitId, payload = {}, submit } = {}) => {
  const id = requireUnitId(unitId);
  await assertActiveUnit(id);

  const submitAction =
    submit === undefined || submit === null || submit === ""
      ? null
      : String(submit).trim().toLowerCase();

  if (submitAction && !SUBMIT_ACTIONS.has(submitAction)) {
    throw createValidationError(["submit must be one of: tool1, tool2"]);
  }

  const { updates } = pickAndValidateUpdatableFields(payload);
  if (submitAction === "tool1") updates.tool1Submitted = true;
  if (submitAction === "tool2") updates.tool2Submitted = true;

  const response = await findOrCreateDmwoResponse(id);
  if (Object.keys(updates).length === 0) return response;

  await response.update(updates);
  return response;
};

const toNumber = (value) => {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * DMWO dashboard universe: approved non-CGO PMJVK units with unitCost >= 500.
 * Matches the units-list-by-role set used for DMWO (hideCgoUnits + isPmjvk + minUnitCost).
 */
const getDmwoDashboard = async () => {
  const [rows] = await db.sequelize.query(`
    SELECT
      COUNT(*)::int AS "totalUnits",
      COALESCE(SUM(pud."unitCost"), 0) AS "totalUnitCost",
      COALESCE(SUM(pud."centralShare"), 0) AS "totalCentralShare"
    FROM "projectUnitDetails" pud
    INNER JOIN "projects" p ON p."Id" = pud."projectId"
    INNER JOIN "refStatuses" rs ON rs."Id" = p."refStatusId"
    WHERE p."cgoId" IS NULL
      AND p."isPmjvk" = 1
      AND pud."unitCost" >= 500
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND UPPER(rs."name") = 'APPROVED'
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
  `);

  const row = rows[0] || {};
  return {
    totalUnits: toNumber(row.totalUnits),
    totalUnitCost: toNumber(row.totalUnitCost),
    totalCentralShare: toNumber(row.totalCentralShare),
  };
};

module.exports = {
  getDmwoResponseByUnitId,
  saveDmwoResponse,
  getDmwoDashboard,
};

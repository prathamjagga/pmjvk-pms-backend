"use strict";

const { z } = require("zod");
const { validate } = require("./index")
const { resReqError } = require("../utils/response");
const db = require("../models");


// Case IX/X: whitelisted character sets prevent HTML injection and reject unexpected
// special characters at the API boundary.
const safeNameField = (maxLen) =>
  z
    .string()
    .min(1)
    .max(maxLen)
    .regex(
      /^[a-zA-Zऀ-ॿ\s\-'.]+$/,
      "Field contains invalid characters (only letters, spaces, hyphens, apostrophes allowed)"
    );

// Username: letters, digits, dots, underscores, hyphens — no HTML metacharacters
const usernameField = z
  .string()
  .min(3, "Username must be at least 3 characters")
  .max(50)
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    "Username can only contain letters, numbers, dots, underscores, and hyphens"
  );

const baseUserSchema = z
  .object({
    firstName: safeNameField(20),
    lastName: safeNameField(20),
    email: z.string().email(),
    phoneNumber: z
      .string()
      .min(10, "Please enter a valid mobile number.")
      .max(15, "Please enter a valid mobile number.")
      .regex(/^\d+$/, "Phone number must contain digits only"),
    roleId: z.string().min(1),
    stateId: z.string().min(1),
    districtId: z.string().min(1),
    blockId: z
      .string()
      .transform((val) => (val.trim() === "" ? null : val))
      .nullable(),
    username: usernameField,
  })
  .passthrough();

// Case XI: enforce strong password policy — min 8 chars with mixed case, digit, and special char.
const strongPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character");

const createUserSchema = baseUserSchema.extend({
  password: strongPassword,
});

const updateUserSchema = baseUserSchema.extend({
  password: strongPassword.optional(),
});

const officerUserSchema = baseUserSchema.omit({
  blockId: true,
  username: true,
  email: true
})

const changeUserActiveStatusSchema = z.object({
  userId: z.string().min(1),
  isActive: z.boolean(),
});

// Case XVIII: change password requires current + new password
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: strongPassword,
});


const OFFICER_ROLE_NAMES = ["District Officer", "Field Officer", "State Officer"];
const validateUserCreateOrUpdate = (schema) => async (req, res, next) => {
  try {
    if(!req?.body?.roleId) return resReqError(res, "Validation Error: roleId is required to create or update users.");
    const role = await db.roles.findByPk(req.body.roleId, {
      attributes: [
        "name"
      ]
    });
    if(!role) return resReqError(res, "Validation Error: Invalid role.");
    let parsed = null;
    if(OFFICER_ROLE_NAMES.includes(role.name)) {
      parsed = officerUserSchema.parse(req.body);
    }
    else {
      parsed = schema.parse(req.body)
    }
    req.validatedBody = parsed;
    return next();
  } catch (err) {
    return resReqError(res, "Validation Error(s)", err.issues.map(i => {
      if (i?.path?.length) {
        i.message += " for " + i?.path?.join(".");
      }
      return i;
    }))
  }
}


module.exports = {
  createUserSchema,
  updateUserSchema,
  changeUserActiveStatusSchema,
  changePasswordSchema,
  validateUserCreateOrUpdate
};


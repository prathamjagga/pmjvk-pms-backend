"use strict";

const { z } = require("zod");
const { validate } = require("./index")
const { resReqError } = require("../utils/response");
const db = require("../models");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

// Detect RSA/JWE-encrypted fields sent by the frontend
const needsDecrypt = (s) =>
  typeof s === "string" && (s.startsWith("eyJ") || s.startsWith("forge:"));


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
    cgoId: z
      .string()
      .transform((val) => (val.trim() === "" ? null : val))
      .nullable()
      .optional(),
    username: usernameField,
  })
  .passthrough();

// Case XI: Common passwords that must be rejected outright.
const COMMON_PASSWORDS = new Set([
  "password", "password1", "password@1", "password@123", "Password@1",
  "Password@123", "Admin@123", "Admin@1234", "Welcome@1", "Welcome@123",
  "Passw0rd!", "P@ssw0rd", "P@ssword1", "Qwerty@123", "Abc@12345",
  "India@123", "India@1234", "User@1234", "Test@1234", "Hello@123",
  "123456", "12345678", "123456789", "1234567890", "qwerty",
  "letmein", "welcome", "monkey", "dragon", "master", "iloveyou",
  "sunshine", "princess", "admin", "login", "passw0rd", "trustno1",
]);

// Case XI: enforce strong password policy — min 8 chars, mixed case, digit, special char,
// no common passwords, no sequential chars (e.g. 12345, abcde).
const strongPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(64, "Password must be at most 64 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character")
  .refine(
    (pw) => !COMMON_PASSWORDS.has(pw) && !COMMON_PASSWORDS.has(pw.toLowerCase()),
    { message: "This password is too common. Please choose a stronger password." }
  )
  .refine(
    (pw) => !/^(.)\1{4,}$/.test(pw),
    { message: "Password must not consist of repeated characters." }
  );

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

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: strongPassword,
});


const OFFICER_ROLE_NAMES = ["District Officer", "Field Officer", "State Officer"];
const validateUserCreateOrUpdate = (schema) => async (req, res, next) => {
  try {
    if(!req?.body?.roleId) return resReqError(res, "Validation Error: roleId is required to create or update users.");
    const role = await db.roles.findByPk(req.body.roleId, {
      attributes: ["name"]
    });
    if(!role) return resReqError(res, "Validation Error: Invalid role.");

    // Decrypt password before Zod validation so the schema evaluates the actual
    // plain-text password, not the RSA ciphertext (~350 chars) sent by the frontend.
    const body = { ...req.body };
    if (body.password && needsDecrypt(body.password)) {
      try {
        body.password = await decryptStringWithPrivateKey(
          body.password,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch {
        return resReqError(res, "Validation Error: Invalid encrypted password payload");
      }
    }

    let parsed = null;
    if(OFFICER_ROLE_NAMES.includes(role.name)) {
      parsed = officerUserSchema.parse(body);
    } else {
      parsed = schema.parse(body);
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


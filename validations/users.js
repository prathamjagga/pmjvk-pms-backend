"use strict";

const { z } = require("zod");
const { validate } = require("./index")
const { resReqError } = require("../utils/response");
const db = require("../models");


const baseUserSchema = z
  .object({
    firstName: z.string().max(20),
    lastName: z.string().max(20),
    email: z.string().email(),
    phoneNumber: z.string().min(10, "Please enter a valid mobile number.").max(15, "Please enter a valid mobile number."),
    roleId: z.string().min(1),
    stateId: z.string().min(1),
    districtId: z.string().min(1),
    blockId: z
      .string()
      .transform((val) => (val.trim() === "" ? null : val))
      .nullable(),
    username: z.string().min(1),
  })
  .passthrough();

const createUserSchema = baseUserSchema.extend({
  password: z.string().min(8),
});

const updateUserSchema = baseUserSchema.extend({
  password: z.string().min(8).optional(),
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
  validateUserCreateOrUpdate
};


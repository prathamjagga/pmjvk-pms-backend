"use strict";

const { z } = require("zod");

const baseUserSchema = z
  .object({
    firstName: z.string().max(20),
    lastName: z.string().max(20),
    email: z.string().email(),
    phoneNumber: z.string().min(10).max(15),
    roleId: z.string().min(1),
    stateId: z.string().min(1),
    districtId: z.string().min(1),
    blockId: z.string().min(1),
    username: z.string().min(1),
  })
  .passthrough();

const createUserSchema = baseUserSchema.extend({
  password: z.string().min(8),
});

const updateUserSchema = baseUserSchema.extend({
  password: z.string().min(8).optional(),
});

const changeUserActiveStatusSchema = z.object({
  userId: z.string().min(1),
  isActive: z.boolean(),
});

module.exports = {
  createUserSchema,
  updateUserSchema,
  changeUserActiveStatusSchema,
};


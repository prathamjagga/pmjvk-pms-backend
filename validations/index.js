"use strict";

const { resReqError } = require("../utils/response");

const validate =
  (schema) =>
  (req, res, next) => {
    try {
      const parsed = schema.parse(req.body);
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
  };

module.exports = { validate };


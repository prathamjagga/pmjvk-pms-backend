"use strict";

const validate =
  (schema) =>
  (req, res, next) => {
    try {
      const parsed = schema.parse(req.body);
      req.validatedBody = parsed;
      return next();
    } catch (err) {
      return res.status(400).send({
        statusCode: "400",
        statusMessage: "Validation Error",
        error: err.errors ?? err.message,
      });
    }
  };

module.exports = { validate };


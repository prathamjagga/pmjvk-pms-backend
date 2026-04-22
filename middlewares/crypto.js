const { decryptObject } = require("../utils/crypto");

const decryptObjectMiddleware = async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return next();
    }

    req.body = await decryptObject(
      req.body,
      process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
    );

    return next();
  } catch (error) {
    console.error("decryptObjectMiddleware error:", error);
    return res.status(400).json({
      statusCode: 400,
      statusMessage: "Bad Request",
      error: "Invalid encrypted payload",
    });
  }
};

module.exports = {
  decryptObjectMiddleware,
};

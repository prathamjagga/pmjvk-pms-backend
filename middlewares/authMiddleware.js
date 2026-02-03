const jwt = require("jsonwebtoken");
const { resReqError } = require("../utils/response");

const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) return resReqError(res, "User not authenticated");

    const token = authHeader.split(" ")[1];
    if (!token) return resReqError(res, "User not authenticated");

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; 
    next();
  } catch (error) {
    console.error(error);
    return resReqError(res, "Invalid or expired token");
  }
};

module.exports = authMiddleware;

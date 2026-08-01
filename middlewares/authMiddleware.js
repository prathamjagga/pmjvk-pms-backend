const jwt = require("jsonwebtoken");
const { unauthenticatedResponse } = require("../utils/response");

const authMiddleware = (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader) return unauthenticatedResponse(res, "User not authenticated");

    const token = authHeader.split(" ")[1];
    if (!token) return unauthenticatedResponse(res, "User not authenticated");

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; 
    next();
  } catch (error) {
    if (error.name !== "TokenExpiredError" && error.name !== "JsonWebTokenError") {
      console.error("authMiddleware unexpected error:", error);
    }
    return unauthenticatedResponse(res, "Invalid or expired token");
  }
};

module.exports = authMiddleware;

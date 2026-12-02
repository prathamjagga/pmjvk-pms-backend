"use strict";

const successResponse = (res, data, message, statusCode = 200) =>
    res.status(statusCode).json({
        success: true,
        message,
        data,
    });

const errorResponse = (res, error) =>
    res.status(error?.statusCode || 500).json({
        success: false,
        message: error?.message || "Something went wrong",
    });

module.exports = {
    errorResponse,
    successResponse,
};

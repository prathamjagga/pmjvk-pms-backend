"use strict";

const successResponse = (res, data = null, message = "Success", statusCode = 200) => {
    return res.status(statusCode).json({
        success: true,
        message,
        data,
    });
};

const errorResponse = (
    res,
    error,
    defaultMessage = "Something went wrong"
) => {
    const statusCode = error?.statusCode || 500;

    return res.status(statusCode).json({
        success: false,
        message: error?.message || defaultMessage,
    });
};

const createError = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
};

module.exports = {
    successResponse,
    errorResponse,
    createError,
};
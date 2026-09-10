"use strict";

module.exports = (req, res, next) => {

    const allowedEnvironments = new Set([
        "local",
        "development",
        "dev",
        "qa",
        "staging",
    ]);

    const environment =
        (process.env.NODE_ENV || "development").toLowerCase();

    if (
        process.env.TPQC_NO_AUTH !== "true" ||
        !allowedEnvironments.has(environment)
    ) {
        return res.status(404).json({
            success: false,
            message: "TPQC test authentication is disabled",
        });
    }

    if (!process.env.TPQC_TEST_USER_ID) {
        return res.status(500).json({
            success: false,
            message: "TPQC_TEST_USER_ID is not configured",
        });
    }

    /*
     * TEMPORARY DEVELOPMENT ONLY
     *
     * Replace this with an actual users.Id
     * from your database.
     */
    req.user = {
        userId: process.env.TPQC_TEST_USER_ID,
    };

    next();
};
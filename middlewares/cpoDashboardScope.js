"use strict";

const mergeCpoDashboardFilters = (filters, scope) => {
    if (!scope) return filters;
    return {
        ...filters,
        ...scope,
        isCPO: true,
    };
};

const middleware = (req, res, next) => {
    if (String(req.query?.isCPO || "").trim().toLowerCase() === "true") {
        req.cpoDashboardScope = { isCPO: true };
    }
    return next();
};

module.exports = middleware;
module.exports.mergeCpoDashboardFilters = mergeCpoDashboardFilters;

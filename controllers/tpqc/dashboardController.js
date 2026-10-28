"use strict";

const dashboardService = require("../../services/tpqc/tpqcDashboardService");
const {
    successResponse,
    errorResponse,
} = require("../../utils/tpqcResponse");

const getDashboard = async (req, res) => {
    try {
        const result = await dashboardService.getDashboard({
            sectorId: req.query.sectorId,
            projectTypeId: req.query.projectTypeId,
            archetypeId: req.query.archetypeId,
            page: req.query.page,
        });

        return successResponse(
            res,
            result,
            "TPQC dashboard fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

module.exports = {
    getDashboard,
};

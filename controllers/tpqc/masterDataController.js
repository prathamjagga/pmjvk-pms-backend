"use strict";

const masterDataService = require("../../services/tpqc/tpqcMasterDataService");
const {
    successResponse,
    errorResponse,
} = require("../../utils/tpqcResponse");

const getSectors = async (req, res) => {
    try {
        const result = await masterDataService.listSectors();
        return successResponse(res, result, "Sectors fetched successfully");
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getProjectTypesBySector = async (req, res) => {
    try {
        const result = await masterDataService.listProjectTypesBySector(
            req.params.sectorId
        );
        return successResponse(
            res,
            result,
            "Project types fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getArchetypesByProjectType = async (req, res) => {
    try {
        const result = await masterDataService.listArchetypesByProjectType(
            req.params.projectTypeId
        );
        return successResponse(
            res,
            result,
            "Archetypes fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

module.exports = {
    getSectors,
    getProjectTypesBySector,
    getArchetypesByProjectType,
};

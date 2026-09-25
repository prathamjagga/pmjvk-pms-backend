"use strict";

const db = require("../../models");
const { createError } = require("../../utils/tpqcResponse");

const listSectors = async () => {
    return db.sectors.findAll({
        where: {
            isDeleted: false,
        },
        attributes: ["Id", "name", "label", "sectorCode"],
        order: [["name", "ASC"]],
    });
};

const listProjectTypesBySector = async (sectorId) => {
    if (!sectorId) {
        throw createError("sectorId is required");
    }

    const sector = await db.sectors.findByPk(sectorId, {
        attributes: ["Id"],
    });

    if (!sector) {
        throw createError("Sector not found", 404);
    }

    return db.projectTypes.findAll({
        where: {
            sectorId,
        },
        attributes: ["Id", "name", "label", "sectorId", "pqProjectTypeId"],
        order: [["name", "ASC"]],
    });
};

const listArchetypesByProjectType = async (projectTypeId) => {
    if (!projectTypeId) {
        throw createError("projectTypeId is required");
    }

    const projectType = await db.projectTypes.findByPk(projectTypeId, {
        attributes: ["Id"],
    });

    if (!projectType) {
        throw createError("Project type not found", 404);
    }

    return db.projectSubTypes.findAll({
        where: {
            projectTypeId,
        },
        attributes: ["Id", "name", "label", "projectTypeId"],
        order: [["name", "ASC"]],
    });
};

module.exports = {
    listSectors,
    listProjectTypesBySector,
    listArchetypesByProjectType,
};

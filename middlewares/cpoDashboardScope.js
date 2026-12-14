"use strict";

const db = require("../models");
const { getCpoAssignedProjectIdsForUser } = require("../services/dashboard/filterUtils");

const normalizeRoleName = (value) =>
    String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const isCpoRole = (role) =>
    [role?.name, role?.label].some((value) => normalizeRoleName(value) === "cpo");

const forbiddenCpoResponse = (res) =>
    res.status(403).json({
        statusCode: "403",
        statusMessage: "CPO account is not mapped to an active CPO district.",
        error: "CPO district mapping required",
    });

const mergeCpoDashboardFilters = (filters, scope) => {
    if (!scope) return filters;
    return {
        ...filters,
        ...scope,
        isCPO: true,
    };
};

const middleware = async (req, res, next) => {
    const cpoRequested =
        String(req.query?.isCPO || "").trim().toLowerCase() === "true";
    const userId = req.user?.userId || req.user?.id || req.user?.Id;

    if (!userId) {
        if (cpoRequested) return forbiddenCpoResponse(res);
        return next();
    }

    try {
        const user = await db.users.findByPk(userId, {
            attributes: ["Id", "stateId", "districtId", "isActive", "isDeleted"],
            include: [
                {
                    model: db.roles,
                    as: "role",
                    attributes: ["name", "label"],
                    required: false,
                },
                {
                    model: db.districts,
                    as: "district",
                    attributes: ["Id", "stateId", "isCPO"],
                    required: false,
                },
            ],
        });

        if (!user) {
            if (cpoRequested) return forbiddenCpoResponse(res);
            return next();
        }

        if (isCpoRole(user.role)) {
            const district = user.district;
            const hasValidDistrict =
                user.isActive === true &&
                Number(user.isDeleted) === 0 &&
                Boolean(user.stateId) &&
                Boolean(user.districtId) &&
                district?.isCPO === true &&
                String(district.stateId) === String(user.stateId);

            if (!hasValidDistrict) return forbiddenCpoResponse(res);

            const cpoProjectIds = await getCpoAssignedProjectIdsForUser(user.Id);
            const projects = cpoProjectIds.length
                ? await db.projects.findAll({
                    where: { Id: { [db.Sequelize.Op.in]: cpoProjectIds } },
                    attributes: ["stateId", "districtId"],
                    raw: true,
                })
                : [];
            const projectLocations = new Map(
                projects
                    .filter((project) => project.stateId && project.districtId)
                    .map((project) => [
                        `${project.stateId}|${project.districtId}`,
                        { stateId: project.stateId, districtId: project.districtId },
                    ])
            );
            const scope = {
                isCPO: true,
                cpoProjectIds,
            };
            if (projectLocations.size === 1) {
                Object.assign(scope, projectLocations.values().next().value);
            }
            req.cpoDashboardScope = scope;
        } else if (cpoRequested) {
            req.cpoDashboardScope = { isCPO: true };
        }

        return next();
    } catch (error) {
        return next(error);
    }
};

module.exports = middleware;
module.exports.mergeCpoDashboardFilters = mergeCpoDashboardFilters;

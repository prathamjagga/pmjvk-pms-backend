"use strict";

const {
    tpqcProjectAllocations,
    projects,
    users,
} = require("../../models");

const VALID_TPQC_ROLES = new Set([
    "FO",
    "TPQA",
    "STATE",
    "DISTRICT",
    "IA",
]);


/**
 * Admin allocates a project to a user.
 */
const allocateProject = async ({
    userId,
    projectId,
    role,
    assignedBy,
    remarks,
}) => {
    if (!userId) {
        throw new Error(
            "User ID is required"
        );
    }

    if (!projectId) {
        throw new Error(
            "Project ID is required"
        );
    }

    // Check user
    const user = await users.findOne({
        where: {
            Id: userId,
        },
    });

    if (!user) {
        const error = new Error(
            "User not found"
        );

        error.statusCode = 404;

        throw error;
    }

    const assignedRole = String(role || "").trim().toUpperCase();
    if (!VALID_TPQC_ROLES.has(assignedRole)) {
        const error = new Error(
            "role must be one of FO, TPQA, STATE, DISTRICT, or IA"
        );
        error.statusCode = 400;
        throw error;
    }

    // Check project
    const project = await projects.findOne({
        where: {
            [require("sequelize").Op.or]: [
                { Id: projectId },
                { projectUniqueId: projectId },
            ],
        },
    });

    if (!project) {
        const error = new Error(
            "Project not found"
        );

        error.statusCode = 404;

        throw error;
    }

    // Check existing allocation
    const existing =
        await tpqcProjectAllocations.findOne({
            where: {
                userId,
                projectId: project.Id,
            },
        });

    if (existing) {
        if (!existing.isActive) {
            await existing.update({
                role: assignedRole,
                status: "ASSIGNED",
                isActive: true,
                assignedBy,
                assignedAt: new Date(),
                remarks:
                    remarks || null,
            });

            return existing;
        }

        const error = new Error(
            "Project is already allocated to this user"
        );

        error.statusCode = 409;

        throw error;
    }

    const allocation =
        await tpqcProjectAllocations.create({
            userId,
            projectId: project.Id,
            role: assignedRole,
            status: "ASSIGNED",
            isActive: true,
            assignedBy,
            assignedAt: new Date(),
            remarks:
                remarks || null,
        });

    return allocation;
};


/**
 * Get projects allocated to logged-in user.
 */
const getUserAllocatedProjects = async ({
    userId,
}) => {
    if (!userId) {
        throw new Error(
            "User ID is required"
        );
    }

    return tpqcProjectAllocations.findAll({
        where: {
            userId,
            isActive: true,
            status: "ASSIGNED",
        },

        include: [
            {
                model: projects,
                as: "project",
            },
        ],

        order: [
            ["assignedAt", "DESC"],
        ],
    });
};


/**
 * Check whether user can access project.
 */
const checkProjectAccess = async ({
    userId,
    projectId,
}) => {
    const allocation =
        await tpqcProjectAllocations.findOne({
            where: {
                userId,
                projectId,
                isActive: true,
                status: "ASSIGNED",
            },

            include: [
                {
                    model: projects,
                    as: "project",
                },
            ],
        });

    if (!allocation) {
        const error = new Error(
            "You are not authorized to access this project"
        );

        error.statusCode = 403;

        throw error;
    }

    return allocation;
};


/**
 * Deallocate project.
 */
const deallocateProject = async ({
    allocationId,
}) => {
    const allocation =
        await tpqcProjectAllocations.findOne({
            where: {
                Id: allocationId,
            },
        });

    if (!allocation) {
        const error = new Error(
            "Project allocation not found"
        );

        error.statusCode = 404;

        throw error;
    }

    await allocation.update({
        isActive: false,
        status: "DEALLOCATED",
    });

    return allocation;
};


module.exports = {
    allocateProject,
    getUserAllocatedProjects,
    checkProjectAccess,
    deallocateProject,
};